use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use ethers::types::{Address, Signature};
use reputation_common::Member;
use std::str::FromStr;
use std::sync::Arc;
use uuid::Uuid;

use crate::models::{
    AuthSessionResponse, BindWalletPayload, GithubUserApi, GoogleTokenInfo, NonceResponse,
    RecoverWalletPayload, SocialLoginPayload, VerifySignaturePayload,
};
use crate::state::{
    extract_bearer, internal_error, load_session, load_social_session, save_session,
    save_social_session, AppState, SocialSessionInfo, MEMBER_COLUMNS,
};

pub async fn social_login(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<SocialLoginPayload>,
) -> Result<Json<SocialSessionInfo>, StatusCode> {
    let provider = payload.provider.trim().to_lowercase();

    let (social_id, social_handle, avatar_url) = match provider.as_str() {
        "google" => {
            let credential = payload
                .credential
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or(StatusCode::BAD_REQUEST)?;

            let client = reqwest::Client::new();
            let res = client
                .get("https://oauth2.googleapis.com/tokeninfo")
                .query(&[("id_token", credential)])
                .send()
                .await
                .map_err(|_| StatusCode::BAD_GATEWAY)?;

            if !res.status().is_success() {
                return Err(StatusCode::UNAUTHORIZED);
            }

            let info: GoogleTokenInfo = res.json().await.map_err(|_| StatusCode::BAD_GATEWAY)?;
            let expected_client_id = std::env::var("GOOGLE_CLIENT_ID").unwrap_or_else(|_| {
                "428280593243-a4gq2vn4ms9l54jh36o8qekveei6dpj7.apps.googleusercontent.com"
                    .to_string()
            });

            if info.aud != expected_client_id {
                return Err(StatusCode::UNAUTHORIZED);
            }
            if !info.email_verified.is_empty() && info.email_verified != "true" {
                return Err(StatusCode::UNAUTHORIZED);
            }

            (
                format!("google:{}", info.sub),
                info.email.to_lowercase(),
                info.picture,
            )
        }
        "github" => {
            let handle = payload.handle.trim().trim_start_matches('@').to_string();
            if handle.is_empty() {
                return Err(StatusCode::BAD_REQUEST);
            }
            let client = reqwest::Client::new();
            let res = client
                .get(format!("https://api.github.com/users/{}", handle))
                .header("User-Agent", "MeritDAO-API")
                .send()
                .await
                .map_err(|_| StatusCode::BAD_GATEWAY)?;
            if !res.status().is_success() {
                return Err(StatusCode::NOT_FOUND);
            }
            let user: GithubUserApi = res.json().await.map_err(|_| StatusCode::BAD_GATEWAY)?;
            (format!("github:{}", user.id), user.login, Some(user.avatar_url))
        }
        _ => return Err(StatusCode::BAD_REQUEST),
    };

    let existing = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE social_id = $1"
    ))
    .bind(&social_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    // Returning user with an already-bound wallet gets a full AuthSession immediately
    let auth_session = if let Some(ref member) = existing {
        let token = Uuid::new_v4().to_string();
        save_session(&state, &token, &member.wallet_address, &member.role).await?;
        Some(AuthSessionResponse {
            token,
            address: member.wallet_address.clone(),
            role: member.role.clone(),
            is_active_member: member.status == reputation_common::MembershipStatus::Active,
            social_provider: member.social_provider.clone(),
            social_handle: member.social_handle.clone(),
            avatar_url: member.avatar_url.clone(),
        })
    } else {
        None
    };

    let social_token = Uuid::new_v4().to_string();
    let info = SocialSessionInfo {
        social_token,
        social_provider: provider,
        social_id,
        social_handle,
        avatar_url,
        bound_wallet: existing.as_ref().map(|m| m.wallet_address.clone()),
        role: existing.as_ref().map(|m| m.role.clone()),
        auth_session,
    };

    save_social_session(&state, &info).await?;

    Ok(Json(info))
}

pub async fn bind_wallet(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<BindWalletPayload>,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let social_token = extract_bearer(&headers)?;
    let social = load_social_session(&state, &social_token).await?;

    let addr = payload.address.trim().to_lowercase();
    let expected_addr = Address::from_str(&addr).map_err(|_| StatusCode::BAD_REQUEST)?;
    let sig = Signature::from_str(payload.signature.trim()).map_err(|_| StatusCode::BAD_REQUEST)?;
    sig.verify(payload.message.as_str(), expected_addr)
        .map_err(|_| StatusCode::UNAUTHORIZED)?;

    // Check if social_id is already bound to a different wallet
    let existing_by_social = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE social_id = $1"
    ))
    .bind(&social.social_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    if let Some(ref m) = existing_by_social {
        if m.wallet_address.to_lowercase() != addr {
            return Err(StatusCode::CONFLICT);
        }
    }

    // Check if wallet is already bound to a different social_id
    let existing_by_wallet = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE LOWER(wallet_address) = $1"
    ))
    .bind(&addr)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    if let Some(ref m) = existing_by_wallet {
        if let Some(ref sid) = m.social_id {
            if sid != &social.social_id {
                return Err(StatusCode::CONFLICT);
            }
        }
    }

    let admin_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM members WHERE role = 'admin'")
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    let is_env_admin = state.admin_wallets.contains(&addr);
    let role = if is_env_admin
        || (existing_by_social.is_none() && existing_by_wallet.is_none() && admin_count == 0)
    {
        "admin".to_string()
    } else {
        existing_by_social
            .as_ref()
            .or(existing_by_wallet.as_ref())
            .map(|m| m.role.clone())
            .unwrap_or_else(|| "member".to_string())
    };

    let member = sqlx::query_as::<_, Member>(&format!(
        "INSERT INTO members (
            wallet_address, status, role, social_provider, social_id, social_handle, avatar_url,
            github_username, github_avatar_url
         )
         VALUES ($1, 'active', $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (wallet_address) DO UPDATE
         SET social_provider = EXCLUDED.social_provider,
             social_id = EXCLUDED.social_id,
             social_handle = EXCLUDED.social_handle,
             avatar_url = EXCLUDED.avatar_url
         RETURNING {MEMBER_COLUMNS}"
    ))
    .bind(&addr)
    .bind(&role)
    .bind(&social.social_provider)
    .bind(&social.social_id)
    .bind(&social.social_handle)
    .bind(&social.avatar_url)
    .bind(if social.social_provider == "github" {
        Some(social.social_handle.clone())
    } else {
        None
    })
    .bind(if social.social_provider == "github" {
        social.avatar_url.clone()
    } else {
        None
    })
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    let token = Uuid::new_v4().to_string();
    save_session(&state, &token, &addr, &member.role).await?;

    Ok(Json(AuthSessionResponse {
        token,
        address: addr,
        role: member.role,
        is_active_member: true,
        social_provider: member.social_provider,
        social_handle: member.social_handle,
        avatar_url: member.avatar_url,
    }))
}

pub async fn recover_wallet(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<RecoverWalletPayload>,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let social_token = extract_bearer(&headers)?;
    let social = load_social_session(&state, &social_token).await?;

    let new_addr = payload.new_address.trim().to_lowercase();
    let expected_addr = Address::from_str(&new_addr).map_err(|_| StatusCode::BAD_REQUEST)?;
    let sig = Signature::from_str(payload.signature.trim()).map_err(|_| StatusCode::BAD_REQUEST)?;
    sig.verify(payload.message.as_str(), expected_addr)
        .map_err(|_| StatusCode::UNAUTHORIZED)?;

    let existing = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE social_id = $1"
    ))
    .bind(&social.social_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let old_wallet = existing.wallet_address.clone();
    if old_wallet.to_lowercase() == new_addr {
        return Err(StatusCode::BAD_REQUEST);
    }

    // Ensure new wallet isn't already owned by another social profile
    let wallet_taken: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM members WHERE LOWER(wallet_address) = $1 AND id != $2",
    )
    .bind(&new_addr)
    .bind(existing.id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    if wallet_taken.is_some() {
        return Err(StatusCode::CONFLICT);
    }

    sqlx::query(
        "INSERT INTO wallet_recovery_logs (member_id, old_wallet, new_wallet) VALUES ($1, $2, $3)",
    )
    .bind(existing.id)
    .bind(&old_wallet)
    .bind(&new_addr)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    // Update contributions & projects referencing old wallet
    sqlx::query("UPDATE contributions SET contributor_address = $2 WHERE LOWER(contributor_address) = LOWER($1)")
        .bind(&old_wallet)
        .bind(&new_addr)
        .execute(&state.db)
        .await
        .ok();

    let updated = sqlx::query_as::<_, Member>(&format!(
        "UPDATE members SET wallet_address = $2 WHERE id = $1 RETURNING {MEMBER_COLUMNS}"
    ))
    .bind(existing.id)
    .bind(&new_addr)
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    let token = Uuid::new_v4().to_string();
    save_session(&state, &token, &new_addr, &updated.role).await?;

    Ok(Json(AuthSessionResponse {
        token,
        address: new_addr,
        role: updated.role,
        is_active_member: true,
        social_provider: updated.social_provider,
        social_handle: updated.social_handle,
        avatar_url: updated.avatar_url,
    }))
}

pub async fn get_auth_nonce(
    State(state): State<Arc<AppState>>,
    Path(address): Path<String>,
) -> Json<NonceResponse> {
    let addr = address.trim().to_lowercase();
    let nonce = Uuid::new_v4().simple().to_string();
    let message = format!("Sign in to MeritDAO\nAddress: {}\nNonce: {}", addr, nonce);

    state.nonces.write().await.insert(addr, message.clone());
    Json(NonceResponse { nonce, message })
}

pub async fn verify_auth_signature(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<VerifySignaturePayload>,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let addr = payload.address.trim().to_lowercase();
    let expected_msg = state
        .nonces
        .write()
        .await
        .remove(&addr)
        .ok_or(StatusCode::UNAUTHORIZED)?;

    if expected_msg != payload.message {
        return Err(StatusCode::UNAUTHORIZED);
    }

    let expected_addr = Address::from_str(&addr).map_err(|_| StatusCode::BAD_REQUEST)?;
    let sig = Signature::from_str(payload.signature.trim()).map_err(|_| StatusCode::BAD_REQUEST)?;
    sig.verify(payload.message.as_str(), expected_addr)
        .map_err(|_| StatusCode::UNAUTHORIZED)?;

    let existing = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE LOWER(wallet_address) = $1"
    ))
    .bind(&addr)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    // First-time users MUST sign in with Google and bind their wallet before wallet-only login works
    let member = match existing {
        Some(m) if m.social_id.is_some() => {
            let is_env_admin = state.admin_wallets.contains(&addr);
            if is_env_admin && m.role != "admin" {
                sqlx::query_as::<_, Member>(&format!(
                    "UPDATE members SET role = 'admin' WHERE id = $1 RETURNING {MEMBER_COLUMNS}"
                ))
                .bind(m.id)
                .fetch_one(&state.db)
                .await
                .map_err(internal_error)?
            } else {
                m
            }
        }
        _ => return Err(StatusCode::FORBIDDEN),
    };

    let token = Uuid::new_v4().to_string();
    save_session(&state, &token, &addr, &member.role).await?;

    Ok(Json(AuthSessionResponse {
        token,
        address: addr,
        role: member.role,
        is_active_member: member.status == reputation_common::MembershipStatus::Active,
        social_provider: member.social_provider,
        social_handle: member.social_handle,
        avatar_url: member.avatar_url,
    }))
}

pub async fn get_auth_me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;

    let member = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE LOWER(wallet_address) = $1"
    ))
    .bind(&session.address)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    let role = member
        .as_ref()
        .map(|m| m.role.clone())
        .unwrap_or(session.role);
    let is_active_member = member
        .as_ref()
        .map(|m| m.status == reputation_common::MembershipStatus::Active)
        .unwrap_or(false);

    Ok(Json(AuthSessionResponse {
        token,
        address: session.address,
        role,
        is_active_member,
        social_provider: member.as_ref().and_then(|m| m.social_provider.clone()),
        social_handle: member.as_ref().and_then(|m| m.social_handle.clone()),
        avatar_url: member.as_ref().and_then(|m| m.avatar_url.clone()),
    }))
}
