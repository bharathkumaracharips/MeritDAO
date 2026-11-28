use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use ethers::types::{Address, Signature};
use reputation_common::{
    Contribution, FeatureApplication, Member, Project, ProjectFeature, ReputationLog,
};
use std::str::FromStr;
use std::sync::Arc;

use crate::models::{
    CreateMemberPayload, GithubUserApi, LinkGithubPayload, MemberFullProfileResponse, Pagination,
    UpdateRolePayload, WalletRecoveryLog,
};
use crate::state::{
    extract_bearer, internal_error, load_session, AppState, APPLICATION_COLUMNS,
    CONTRIBUTION_COLUMNS, FEATURE_COLUMNS, MEMBER_COLUMNS, PROJECT_COLUMNS,
};

pub async fn update_member_role(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(address): Path<String>,
    Json(payload): Json<UpdateRolePayload>,
) -> Result<Json<Member>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;

    if session.role != "admin" {
        return Err(StatusCode::FORBIDDEN);
    }

    let role = payload.role.trim().to_lowercase();
    if !matches!(role.as_str(), "admin" | "reviewer" | "arbitrator" | "member") {
        return Err(StatusCode::BAD_REQUEST);
    }

    let query = format!(
        "UPDATE members SET role = $2 WHERE LOWER(wallet_address) = LOWER($1) RETURNING {MEMBER_COLUMNS}"
    );
    let updated = sqlx::query_as::<_, Member>(&query)
        .bind(address)
        .bind(role)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

pub async fn get_member_profile(
    State(state): State<Arc<AppState>>,
    Path(address): Path<String>,
) -> Result<Json<Member>, StatusCode> {
    let query = format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE LOWER(wallet_address) = LOWER($1)"
    );
    let member = sqlx::query_as::<_, Member>(&query)
        .bind(address)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(member))
}

pub async fn get_member_full_profile(
    State(state): State<Arc<AppState>>,
    Path(address): Path<String>,
) -> Result<Json<MemberFullProfileResponse>, StatusCode> {
    let addr = address.trim().to_lowercase();
    let member = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE LOWER(wallet_address) = $1"
    ))
    .bind(&addr)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let created_projects = sqlx::query_as::<_, Project>(&format!(
        "SELECT {PROJECT_COLUMNS} FROM projects WHERE LOWER(creator_address) = $1 OR LOWER(lead_address) = $1 ORDER BY created_at DESC"
    ))
    .bind(&addr)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let assigned_features = sqlx::query_as::<_, ProjectFeature>(&format!(
        "SELECT {FEATURE_COLUMNS} FROM project_features WHERE LOWER(assigned_address) = $1 ORDER BY created_at DESC"
    ))
    .bind(&addr)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let applications = sqlx::query_as::<_, FeatureApplication>(&format!(
        "SELECT {APPLICATION_COLUMNS} FROM feature_applications WHERE LOWER(applicant_address) = $1 ORDER BY created_at DESC"
    ))
    .bind(&addr)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let contributions = sqlx::query_as::<_, Contribution>(&format!(
        "SELECT {CONTRIBUTION_COLUMNS} FROM contributions WHERE LOWER(contributor_address) = $1 ORDER BY submitted_at DESC"
    ))
    .bind(&addr)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let reputation_logs = sqlx::query_as::<_, ReputationLog>(
        "SELECT id, wallet_address, amount_delta::TEXT AS amount_delta, is_mint, reason, block_number, transaction_hash, created_at
         FROM reputation_logs WHERE LOWER(wallet_address) = $1 ORDER BY created_at DESC LIMIT 50",
    )
    .bind(&addr)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    let recovery_logs = sqlx::query_as::<_, WalletRecoveryLog>(
        "SELECT id, old_wallet, new_wallet, recovered_at FROM wallet_recovery_logs WHERE member_id = $1 ORDER BY recovered_at DESC",
    )
    .bind(member.id)
    .fetch_all(&state.db)
    .await
    .map_err(internal_error)?;

    Ok(Json(MemberFullProfileResponse {
        member,
        created_projects,
        assigned_features,
        applications,
        contributions,
        reputation_logs,
        recovery_logs,
    }))
}

pub async fn get_leaderboard(
    State(state): State<Arc<AppState>>,
    Query(pagination): Query<Pagination>,
) -> Result<Json<Vec<Member>>, StatusCode> {
    let limit = pagination.limit.unwrap_or(50).min(100);
    let offset = (pagination.page.unwrap_or(1) - 1) * limit;
    let query = format!(
        "SELECT {MEMBER_COLUMNS} FROM members ORDER BY decayed_reputation DESC LIMIT $1 OFFSET $2"
    );

    let items = sqlx::query_as::<_, Member>(&query)
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

pub async fn create_member(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<CreateMemberPayload>,
) -> Result<(StatusCode, Json<Member>), StatusCode> {
    let wallet = payload.wallet_address.trim().to_lowercase();
    let query = format!(
        "INSERT INTO members (wallet_address, identity_nullifier, status)
         VALUES ($1, $2, 'active')
         ON CONFLICT (wallet_address) DO UPDATE SET status = 'active'
         RETURNING {MEMBER_COLUMNS}"
    );
    let member = sqlx::query_as::<_, Member>(&query)
        .bind(wallet)
        .bind(payload.identity_nullifier)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(member)))
}

pub async fn link_github_account(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<LinkGithubPayload>,
) -> Result<Json<Member>, StatusCode> {
    let addr = payload.address.trim().to_lowercase();
    let username = payload.github_username.trim().trim_start_matches('@');
    if username.is_empty() {
        return Err(StatusCode::BAD_REQUEST);
    }

    let expected_addr = Address::from_str(&addr).map_err(|_| StatusCode::BAD_REQUEST)?;
    let sig = Signature::from_str(payload.signature.trim()).map_err(|_| StatusCode::BAD_REQUEST)?;
    sig.verify(payload.message.as_str(), expected_addr)
        .map_err(|_| StatusCode::UNAUTHORIZED)?;

    if !payload.message.to_lowercase().contains(&addr)
        || !payload.message.to_lowercase().contains(&username.to_lowercase())
    {
        return Err(StatusCode::BAD_REQUEST);
    }

    let client = reqwest::Client::new();
    let gh_res = client
        .get(format!("https://api.github.com/users/{}", username))
        .header("User-Agent", "MeritDAO-API")
        .send()
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;

    if !gh_res.status().is_success() {
        return Err(StatusCode::NOT_FOUND);
    }

    let gh_user: GithubUserApi = gh_res.json().await.map_err(|_| StatusCode::BAD_GATEWAY)?;

    let conflict: Option<String> = sqlx::query_scalar(
        "SELECT wallet_address FROM members WHERE (LOWER(github_username) = LOWER($1) OR github_id = $2) AND LOWER(wallet_address) != $3",
    )
    .bind(&gh_user.login)
    .bind(gh_user.id)
    .bind(&addr)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    if conflict.is_some() {
        return Err(StatusCode::CONFLICT);
    }

    let query = format!(
        "INSERT INTO members (wallet_address, status, github_username, github_id, github_avatar_url)
         VALUES ($1, 'active', $2, $3, $4)
         ON CONFLICT (wallet_address) DO UPDATE
         SET github_username = EXCLUDED.github_username,
             github_id = EXCLUDED.github_id,
             github_avatar_url = EXCLUDED.github_avatar_url
         RETURNING {MEMBER_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, Member>(&query)
        .bind(&addr)
        .bind(&gh_user.login)
        .bind(gh_user.id)
        .bind(&gh_user.avatar_url)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(updated))
}
