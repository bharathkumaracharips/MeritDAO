use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, patch, post},
    Json, Router,
};
use ethers::types::{Address, Signature};
use reputation_common::{
    Config, Contribution, FeatureApplication, GovernanceProposal, Member, Project, ProjectFeature,
};
use serde::{Deserialize, Serialize};
use sqlx::{postgres::PgPoolOptions, PgPool};
use std::collections::HashMap;
use std::str::FromStr;
use std::sync::Arc;
use tokio::sync::RwLock;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};
use uuid::Uuid;

#[derive(Clone)]
struct SessionInfo {
    address: String,
    role: String,
}

#[derive(Clone, Serialize)]
struct SocialSessionInfo {
    social_token: String,
    social_provider: String,
    social_id: String,
    social_handle: String,
    avatar_url: Option<String>,
    bound_wallet: Option<String>,
    role: Option<String>,
}

#[derive(Clone)]
struct AppState {
    db: PgPool,
    _config: Config,
    nonces: Arc<RwLock<HashMap<String, String>>>,
    sessions: Arc<RwLock<HashMap<String, SessionInfo>>>,
    social_sessions: Arc<RwLock<HashMap<String, SocialSessionInfo>>>,
    admin_wallets: Vec<String>,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    timestamp: chrono::DateTime<chrono::Utc>,
}

#[derive(Serialize)]
struct NonceResponse {
    nonce: String,
    message: String,
}

#[derive(Deserialize)]
struct VerifySignaturePayload {
    address: String,
    signature: String,
    message: String,
}

#[derive(Serialize)]
struct AuthSessionResponse {
    token: String,
    address: String,
    role: String,
    is_active_member: bool,
    social_provider: Option<String>,
    social_handle: Option<String>,
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct SocialLoginPayload {
    provider: String, // "github" | "google"
    handle: String,
}

#[derive(Deserialize)]
struct BindWalletPayload {
    address: String,
    signature: String,
    message: String,
}

#[derive(Deserialize)]
struct RecoverWalletPayload {
    new_address: String,
    signature: String,
    message: String,
}

#[derive(Deserialize)]
struct UpdateRolePayload {
    role: String,
}

#[derive(Deserialize)]
struct LinkGithubPayload {
    address: String,
    github_username: String,
    signature: String,
    message: String,
}

#[derive(Deserialize)]
struct GithubUserApi {
    id: i64,
    login: String,
    avatar_url: String,
}

#[derive(Deserialize)]
struct GithubPullUser {
    login: String,
}

#[derive(Deserialize)]
struct GithubPullApi {
    number: i64,
    title: String,
    html_url: String,
    state: String,
    user: GithubPullUser,
    created_at: String,
}

#[derive(Serialize)]
struct ProjectPullResponse {
    number: i64,
    title: String,
    html_url: String,
    state: String,
    author_login: String,
    created_at: String,
}

#[derive(Deserialize)]
struct Pagination {
    page: Option<i64>,
    limit: Option<i64>,
}

#[derive(Deserialize)]
struct CreateProjectPayload {
    slug: String,
    name: String,
    description: String,
    repo_url: Option<String>,
    lead_address: Option<String>,
    creator_address: Option<String>,
    min_bounty_eth: Option<String>,
    max_bounty_eth: Option<String>,
    category_id: Option<String>,
    base_reward: Option<String>,
    max_reward_cap: Option<String>,
    min_quality_bps: Option<i32>,
    max_quality_bps: Option<i32>,
    min_impact_bps: Option<i32>,
    max_impact_bps: Option<i32>,
}

#[derive(Deserialize)]
struct ModerateProjectPayload {
    action: String, // "approve" | "reject"
    rejection_reason: Option<String>,
}

#[derive(Deserialize)]
struct UpdateProjectStatusPayload {
    status: String,
}

#[derive(Deserialize)]
struct CreateFeaturePayload {
    id: Option<Uuid>,
    title: String,
    requirements: String,
    difficulty: String, // "easy" | "medium" | "hard" | "critical"
    bounty_amount: String,
    deadline_days: i32,
    escrow_funded: Option<bool>,
    escrow_tx_hash: Option<String>,
}

#[derive(Deserialize)]
struct ApplyFeaturePayload {
    applicant_address: String,
    pitch: String,
}

#[derive(Deserialize)]
struct SelectBuilderPayload {
    application_id: Uuid,
}

#[derive(Deserialize)]
struct SubmitFeaturePrPayload {
    pr_url: String,
}

#[derive(Deserialize)]
struct ResolveFeaturePayload {
    action: String, // "complete" | "slash"
    settlement_tx_hash: Option<String>,
}

#[derive(Deserialize)]
struct CreateContributionPayload {
    onchain_id: Option<String>,
    contributor_address: String,
    category_id: String,
    evidence_hash: String,
    ipfs_metadata_uri: String,
    project_id: Option<Uuid>,
}

#[derive(Deserialize)]
struct ReviewContributionPayload {
    action: String,
    quality_multiplier_bps: Option<i32>,
    impact_multiplier_bps: Option<i32>,
    calculated_reputation: Option<String>,
    rejection_reason: Option<String>,
}

#[derive(Deserialize)]
struct CreateMemberPayload {
    wallet_address: String,
    identity_nullifier: Option<String>,
}

#[derive(Deserialize)]
struct CreateProposalPayload {
    onchain_proposal_id: Option<String>,
    proposer: String,
    title: String,
    description_ipfs_cid: Option<String>,
    start_block: Option<i64>,
    end_block: Option<i64>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env()?;
    tracing::info!("Connecting to database at {}", config.database_url);

    let db = PgPoolOptions::new()
        .max_connections(20)
        .connect_lazy(&config.database_url)?;

    let admin_wallets = std::env::var("ADMIN_WALLETS")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>();

    let state = Arc::new(AppState {
        db,
        _config: config.clone(),
        nonces: Arc::new(RwLock::new(HashMap::new())),
        sessions: Arc::new(RwLock::new(HashMap::new())),
        social_sessions: Arc::new(RwLock::new(HashMap::new())),
        admin_wallets,
    });

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/health", get(health_handler))
        .route("/api/auth/nonce/:address", get(get_auth_nonce))
        .route("/api/auth/verify", post(verify_auth_signature))
        .route("/api/auth/me", get(get_auth_me))
        .route("/api/auth/social", post(social_login))
        .route("/api/auth/bind-wallet", post(bind_wallet))
        .route("/api/auth/recover-wallet", post(recover_wallet))
        .route("/api/github/link", post(link_github_account))
        .route("/api/members", post(create_member))
        .route("/api/members/:address", get(get_member_profile))
        .route("/api/members/:address/role", patch(update_member_role))
        .route(
            "/api/contributions",
            get(get_contributions).post(create_contribution),
        )
        .route(
            "/api/contributions/:id/review",
            patch(review_contribution),
        )
        .route(
            "/api/projects",
            get(get_projects).post(create_project),
        )
        .route(
            "/api/projects/:id",
            get(get_project_by_id)
                .patch(update_project_status)
                .delete(delete_project),
        )
        .route("/api/projects/:id/moderate", patch(moderate_project))
        .route("/api/projects/:id/pulls", get(get_project_pulls))
        .route(
            "/api/projects/:id/features",
            get(get_project_features).post(create_project_feature),
        )
        .route(
            "/api/features/:id/applications",
            get(get_feature_applications),
        )
        .route("/api/features/:id/apply", post(apply_for_feature))
        .route("/api/features/:id/select", post(select_feature_builder))
        .route("/api/features/:id/submit", post(submit_feature_pr))
        .route("/api/features/:id/resolve", post(resolve_feature))
        .route("/api/reputation/leaderboard", get(get_leaderboard))
        .route(
            "/api/governance/proposals",
            get(get_proposals).post(create_proposal),
        )
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state);

    let addr = std::net::SocketAddr::from(([0, 0, 0, 0], config.server_port));
    tracing::info!("MeritDAO API listening on {}", addr);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

async fn health_handler() -> impl IntoResponse {
    Json(HealthResponse {
        status: "ok",
        timestamp: chrono::Utc::now(),
    })
}

const MEMBER_COLUMNS: &str = "id, wallet_address, identity_nullifier, status, role, github_username, github_id, github_avatar_url, social_provider, social_id, social_handle, avatar_url, raw_reputation::TEXT AS raw_reputation, decayed_reputation::TEXT AS decayed_reputation, delegated_to, registered_at, last_active_at";
const PROJECT_COLUMNS: &str = "id, slug, name, description, repo_url, lead_address, creator_address, status, min_bounty_eth::TEXT AS min_bounty_eth, max_bounty_eth::TEXT AS max_bounty_eth, admin_reviewed_by, rejection_reason, category_id, base_reward::TEXT AS base_reward, max_reward_cap::TEXT AS max_reward_cap, min_quality_bps, max_quality_bps, min_impact_bps, max_impact_bps, created_at";
const FEATURE_COLUMNS: &str = "id, project_id, title, requirements, difficulty, bounty_amount::TEXT AS bounty_amount, auto_reputation::TEXT AS auto_reputation, slash_penalty::TEXT AS slash_penalty, deadline_days, status, assigned_address, assigned_at, due_at, pr_url, escrow_funded, escrow_tx_hash, settlement_tx_hash, completed_at, created_at";
const APPLICATION_COLUMNS: &str = "id, feature_id, applicant_address, applicant_rep_snapshot::TEXT AS applicant_rep_snapshot, applicant_social_handle, pitch, status, created_at";
const CONTRIBUTION_COLUMNS: &str = "id, onchain_id, contributor_address, category_id, evidence_hash, ipfs_metadata_uri, status, quality_multiplier_bps, impact_multiplier_bps, calculated_reputation::TEXT AS calculated_reputation, eas_attestation_uid, project_id, rejection_reason, submitted_at, finalized_at";
const PROPOSAL_COLUMNS: &str = "id, onchain_proposal_id, proposer, title, description_ipfs_cid, for_votes::TEXT AS for_votes, against_votes::TEXT AS against_votes, abstain_votes::TEXT AS abstain_votes, status, start_block, end_block, eta_timelock, created_at";

fn internal_error(err: sqlx::Error) -> StatusCode {
    tracing::error!(error = %err, "Database query failed");
    StatusCode::INTERNAL_SERVER_ERROR
}

fn calculate_difficulty_reputation(difficulty: &str) -> Result<(&'static str, &'static str), StatusCode> {
    match difficulty.trim().to_lowercase().as_str() {
        "easy" => Ok(("150", "50")),
        "medium" => Ok(("400", "150")),
        "hard" => Ok(("850", "350")),
        "critical" => Ok(("1500", "650")),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

fn extract_bearer(headers: &HeaderMap) -> Result<String, StatusCode> {
    headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|s| s.to_string())
        .ok_or(StatusCode::UNAUTHORIZED)
}

async fn social_login(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<SocialLoginPayload>,
) -> Result<Json<SocialSessionInfo>, StatusCode> {
    let provider = payload.provider.trim().to_lowercase();
    let handle = payload.handle.trim().trim_start_matches('@').to_string();
    if handle.is_empty() {
        return Err(StatusCode::BAD_REQUEST);
    }

    let (social_id, social_handle, avatar_url) = match provider.as_str() {
        "github" => {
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
        "google" => {
            let clean = handle.to_lowercase();
            (format!("google:{}", clean), clean, None)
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

    let social_token = Uuid::new_v4().to_string();
    let info = SocialSessionInfo {
        social_token: social_token.clone(),
        social_provider: provider,
        social_id,
        social_handle,
        avatar_url,
        bound_wallet: existing.as_ref().map(|m| m.wallet_address.clone()),
        role: existing.as_ref().map(|m| m.role.clone()),
    };

    state
        .social_sessions
        .write()
        .await
        .insert(social_token, info.clone());

    Ok(Json(info))
}

async fn bind_wallet(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<BindWalletPayload>,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let social_token = extract_bearer(&headers)?;
    let social = state
        .social_sessions
        .read()
        .await
        .get(&social_token)
        .cloned()
        .ok_or(StatusCode::UNAUTHORIZED)?;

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

    let is_env_admin = state.admin_wallets.contains(&addr);
    let role = if is_env_admin {
        "admin".to_string()
    } else {
        existing_by_social
            .as_ref()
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
    state.sessions.write().await.insert(
        token.clone(),
        SessionInfo {
            address: addr.clone(),
            role: member.role.clone(),
        },
    );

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

async fn recover_wallet(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<RecoverWalletPayload>,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let social_token = extract_bearer(&headers)?;
    let social = state
        .social_sessions
        .read()
        .await
        .get(&social_token)
        .cloned()
        .ok_or(StatusCode::UNAUTHORIZED)?;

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
    state.sessions.write().await.insert(
        token.clone(),
        SessionInfo {
            address: new_addr.clone(),
            role: updated.role.clone(),
        },
    );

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

async fn get_auth_nonce(
    State(state): State<Arc<AppState>>,
    Path(address): Path<String>,
) -> Json<NonceResponse> {
    let addr = address.trim().to_lowercase();
    let nonce = Uuid::new_v4().simple().to_string();
    let message = format!(
        "Sign in to MeritDAO\nAddress: {}\nNonce: {}",
        addr, nonce
    );

    state.nonces.write().await.insert(addr, message.clone());
    Json(NonceResponse { nonce, message })
}

async fn verify_auth_signature(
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

    let admin_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM members WHERE role = 'admin'")
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    let is_env_admin = state.admin_wallets.contains(&addr);
    let default_role = if is_env_admin || (existing.is_none() && admin_count == 0) {
        "admin".to_string()
    } else {
        existing
            .as_ref()
            .map(|m| m.role.clone())
            .unwrap_or_else(|| "member".to_string())
    };

    let member = if let Some(m) = existing {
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
    } else {
        sqlx::query_as::<_, Member>(&format!(
            "INSERT INTO members (wallet_address, status, role)
             VALUES ($1, 'active', $2)
             RETURNING {MEMBER_COLUMNS}"
        ))
        .bind(&addr)
        .bind(&default_role)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?
    };

    let token = Uuid::new_v4().to_string();
    state.sessions.write().await.insert(
        token.clone(),
        SessionInfo {
            address: addr.clone(),
            role: member.role.clone(),
        },
    );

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

async fn get_auth_me(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Result<Json<AuthSessionResponse>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = state
        .sessions
        .read()
        .await
        .get(&token)
        .cloned()
        .ok_or(StatusCode::UNAUTHORIZED)?;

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

async fn update_member_role(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(address): Path<String>,
    Json(payload): Json<UpdateRolePayload>,
) -> Result<Json<Member>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = state
        .sessions
        .read()
        .await
        .get(&token)
        .cloned()
        .ok_or(StatusCode::UNAUTHORIZED)?;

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

async fn get_member_profile(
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

async fn get_contributions(
    State(state): State<Arc<AppState>>,
    Query(pagination): Query<Pagination>,
) -> Result<Json<Vec<Contribution>>, StatusCode> {
    let limit = pagination.limit.unwrap_or(20).min(100);
    let offset = (pagination.page.unwrap_or(1) - 1) * limit;
    let query = format!(
        "SELECT {CONTRIBUTION_COLUMNS} FROM contributions ORDER BY submitted_at DESC LIMIT $1 OFFSET $2"
    );

    let items = sqlx::query_as::<_, Contribution>(&query)
        .bind(limit)
        .bind(offset)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

async fn create_contribution(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<CreateContributionPayload>,
) -> Result<(StatusCode, Json<Contribution>), StatusCode> {
    let contributor = payload.contributor_address.to_lowercase();
    sqlx::query(
        "INSERT INTO members (wallet_address, status) VALUES ($1, 'active') ON CONFLICT (wallet_address) DO NOTHING",
    )
    .bind(&contributor)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    let onchain_id = payload
        .onchain_id
        .unwrap_or_else(|| format!("0x{}", Uuid::new_v4().simple()));

    let query = format!(
        "INSERT INTO contributions (onchain_id, contributor_address, category_id, evidence_hash, ipfs_metadata_uri, project_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'submitted')
         RETURNING {CONTRIBUTION_COLUMNS}"
    );

    let created = sqlx::query_as::<_, Contribution>(&query)
        .bind(onchain_id)
        .bind(contributor)
        .bind(payload.category_id)
        .bind(payload.evidence_hash)
        .bind(payload.ipfs_metadata_uri)
        .bind(payload.project_id)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn review_contribution(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
    Json(payload): Json<ReviewContributionPayload>,
) -> Result<Json<Contribution>, StatusCode> {
    let quality = payload.quality_multiplier_bps.unwrap_or(10_000);
    let impact = payload.impact_multiplier_bps.unwrap_or(10_000);
    let rep = payload
        .calculated_reputation
        .unwrap_or_else(|| "500".to_string());

    let updated = match payload.action.as_str() {
        "approve" => {
            let query = format!(
                "UPDATE contributions
                 SET status = 'approved',
                     quality_multiplier_bps = $2,
                     impact_multiplier_bps = $3,
                     calculated_reputation = $4::NUMERIC,
                     rejection_reason = NULL
                 WHERE id = $1
                 RETURNING {CONTRIBUTION_COLUMNS}"
            );
            sqlx::query_as::<_, Contribution>(&query)
                .bind(id)
                .bind(quality)
                .bind(impact)
                .bind(&rep)
                .fetch_optional(&state.db)
                .await
                .map_err(internal_error)?
        }
        "reject" => {
            let query = format!(
                "UPDATE contributions
                 SET status = 'rejected',
                     calculated_reputation = 0,
                     rejection_reason = $2
                 WHERE id = $1
                 RETURNING {CONTRIBUTION_COLUMNS}"
            );
            sqlx::query_as::<_, Contribution>(&query)
                .bind(id)
                .bind(payload.rejection_reason)
                .fetch_optional(&state.db)
                .await
                .map_err(internal_error)?
        }
        "finalize" => {
            let query = format!(
                "UPDATE contributions
                 SET status = 'finalized',
                     finalized_at = NOW()
                 WHERE id = $1
                 RETURNING {CONTRIBUTION_COLUMNS}"
            );
            sqlx::query_as::<_, Contribution>(&query)
                .bind(id)
                .fetch_optional(&state.db)
                .await
                .map_err(internal_error)?
        }
        _ => return Err(StatusCode::BAD_REQUEST),
    };

    updated.map(Json).ok_or(StatusCode::NOT_FOUND)
}

async fn get_projects(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<Project>>, StatusCode> {
    let query = format!("SELECT {PROJECT_COLUMNS} FROM projects ORDER BY created_at DESC");
    let items = sqlx::query_as::<_, Project>(&query)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

async fn get_project_by_id(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Project>, StatusCode> {
    let query = format!("SELECT {PROJECT_COLUMNS} FROM projects WHERE id = $1");
    let item = sqlx::query_as::<_, Project>(&query)
        .bind(id)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(item))
}

async fn create_project(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<CreateProjectPayload>,
) -> Result<(StatusCode, Json<Project>), StatusCode> {
    let category_id = payload
        .category_id
        .unwrap_or_else(|| payload.slug.to_uppercase());
    let base_reward = payload.base_reward.unwrap_or_else(|| "500".to_string());
    let max_reward_cap = payload.max_reward_cap.unwrap_or_else(|| "3000".to_string());
    let min_bounty = payload.min_bounty_eth.unwrap_or_else(|| "0.05".to_string());
    let max_bounty = payload.max_bounty_eth.unwrap_or_else(|| "1.0".to_string());
    let creator = payload
        .creator_address
        .or_else(|| payload.lead_address.clone())
        .unwrap_or_default()
        .trim()
        .to_lowercase();
    let lead = payload.lead_address.unwrap_or_else(|| creator.clone());

    let query = format!(
        "INSERT INTO projects (
            slug, name, description, repo_url, lead_address, creator_address, status,
            min_bounty_eth, max_bounty_eth,
            category_id, base_reward, max_reward_cap,
            min_quality_bps, max_quality_bps, min_impact_bps, max_impact_bps
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'pending_approval', $7::NUMERIC, $8::NUMERIC, $9, $10::NUMERIC, $11::NUMERIC, $12, $13, $14, $15)
         RETURNING {PROJECT_COLUMNS}"
    );
    let created = sqlx::query_as::<_, Project>(&query)
        .bind(payload.slug.trim())
        .bind(payload.name.trim())
        .bind(payload.description.trim())
        .bind(payload.repo_url.unwrap_or_default().trim().to_string())
        .bind(lead.trim().to_string())
        .bind(creator)
        .bind(min_bounty)
        .bind(max_bounty)
        .bind(category_id.trim())
        .bind(base_reward)
        .bind(max_reward_cap)
        .bind(payload.min_quality_bps.unwrap_or(5000))
        .bind(payload.max_quality_bps.unwrap_or(20000))
        .bind(payload.min_impact_bps.unwrap_or(5000))
        .bind(payload.max_impact_bps.unwrap_or(30000))
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn moderate_project(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<ModerateProjectPayload>,
) -> Result<Json<Project>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = state
        .sessions
        .read()
        .await
        .get(&token)
        .cloned()
        .ok_or(StatusCode::UNAUTHORIZED)?;

    if session.role != "admin" {
        return Err(StatusCode::FORBIDDEN);
    }

    let next_status = match payload.action.as_str() {
        "approve" => "published",
        "reject" => "rejected",
        _ => return Err(StatusCode::BAD_REQUEST),
    };

    let query = format!(
        "UPDATE projects
         SET status = $2,
             admin_reviewed_by = $3,
             rejection_reason = $4
         WHERE id = $1
         RETURNING {PROJECT_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, Project>(&query)
        .bind(id)
        .bind(next_status)
        .bind(session.address)
        .bind(payload.rejection_reason)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

async fn update_project_status(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateProjectStatusPayload>,
) -> Result<Json<Project>, StatusCode> {
    let query = format!(
        "UPDATE projects SET status = $2 WHERE id = $1 RETURNING {PROJECT_COLUMNS}"
    );
    let updated = sqlx::query_as::<_, Project>(&query)
        .bind(id)
        .bind(payload.status)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

async fn delete_project(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, StatusCode> {
    let result = sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    if result.rows_affected() == 0 {
        Err(StatusCode::NOT_FOUND)
    } else {
        Ok(StatusCode::NO_CONTENT)
    }
}

async fn get_project_features(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<Uuid>,
) -> Result<Json<Vec<ProjectFeature>>, StatusCode> {
    let query = format!(
        "SELECT {FEATURE_COLUMNS} FROM project_features WHERE project_id = $1 ORDER BY created_at DESC"
    );
    let items = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(project_id)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

async fn create_project_feature(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<Uuid>,
    Json(payload): Json<CreateFeaturePayload>,
) -> Result<(StatusCode, Json<ProjectFeature>), StatusCode> {
    let project = sqlx::query_as::<_, Project>(&format!(
        "SELECT {PROJECT_COLUMNS} FROM projects WHERE id = $1"
    ))
    .bind(project_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let bounty_val: f64 = payload
        .bounty_amount
        .trim()
        .parse()
        .map_err(|_| StatusCode::BAD_REQUEST)?;
    let min_bounty: f64 = project.min_bounty_eth.parse().unwrap_or(0.0);
    let max_bounty: f64 = project.max_bounty_eth.parse().unwrap_or(f64::MAX);

    if bounty_val < min_bounty || bounty_val > max_bounty {
        return Err(StatusCode::BAD_REQUEST);
    }

    let (auto_rep, slash_pen) = calculate_difficulty_reputation(&payload.difficulty)?;
    let feature_id = payload.id.unwrap_or_else(Uuid::new_v4);

    let query = format!(
        "INSERT INTO project_features (
            id, project_id, title, requirements, difficulty,
            bounty_amount, auto_reputation, slash_penalty, deadline_days,
            escrow_funded, escrow_tx_hash
         )
         VALUES ($1, $2, $3, $4, $5, $6::NUMERIC, $7::NUMERIC, $8::NUMERIC, $9, $10, $11)
         RETURNING {FEATURE_COLUMNS}"
    );

    let created = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(project_id)
        .bind(payload.title.trim())
        .bind(payload.requirements.trim())
        .bind(payload.difficulty.trim().to_lowercase())
        .bind(payload.bounty_amount.trim())
        .bind(auto_rep)
        .bind(slash_pen)
        .bind(payload.deadline_days.max(1))
        .bind(payload.escrow_funded.unwrap_or(false))
        .bind(payload.escrow_tx_hash)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn get_feature_applications(
    State(state): State<Arc<AppState>>,
    Path(feature_id): Path<Uuid>,
) -> Result<Json<Vec<FeatureApplication>>, StatusCode> {
    let query = format!(
        "SELECT {APPLICATION_COLUMNS} FROM feature_applications WHERE feature_id = $1 ORDER BY applicant_rep_snapshot DESC, created_at ASC"
    );
    let items = sqlx::query_as::<_, FeatureApplication>(&query)
        .bind(feature_id)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

async fn apply_for_feature(
    State(state): State<Arc<AppState>>,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<ApplyFeaturePayload>,
) -> Result<(StatusCode, Json<FeatureApplication>), StatusCode> {
    let applicant = payload.applicant_address.trim().to_lowercase();
    let member = sqlx::query_as::<_, Member>(&format!(
        "SELECT {MEMBER_COLUMNS} FROM members WHERE LOWER(wallet_address) = $1"
    ))
    .bind(&applicant)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    let rep_snapshot = member
        .as_ref()
        .map(|m| m.decayed_reputation.clone())
        .unwrap_or_else(|| "0".to_string());
    let social_handle = member
        .as_ref()
        .and_then(|m| m.social_handle.clone().or_else(|| m.github_username.clone()));

    let query = format!(
        "INSERT INTO feature_applications (feature_id, applicant_address, applicant_rep_snapshot, applicant_social_handle, pitch)
         VALUES ($1, $2, $3::NUMERIC, $4, $5)
         RETURNING {APPLICATION_COLUMNS}"
    );

    let created = sqlx::query_as::<_, FeatureApplication>(&query)
        .bind(feature_id)
        .bind(applicant)
        .bind(rep_snapshot)
        .bind(social_handle)
        .bind(payload.pitch.trim())
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(created)))
}

async fn select_feature_builder(
    State(state): State<Arc<AppState>>,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<SelectBuilderPayload>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let app_row = sqlx::query_as::<_, FeatureApplication>(&format!(
        "SELECT {APPLICATION_COLUMNS} FROM feature_applications WHERE id = $1 AND feature_id = $2"
    ))
    .bind(payload.application_id)
    .bind(feature_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    sqlx::query("UPDATE feature_applications SET status = CASE WHEN id = $1 THEN 'selected' ELSE 'not_selected' END WHERE feature_id = $2")
        .bind(payload.application_id)
        .bind(feature_id)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    let query = format!(
        "UPDATE project_features
         SET status = 'in_progress',
             assigned_address = $2,
             assigned_at = NOW(),
             due_at = NOW() + make_interval(days => deadline_days)
         WHERE id = $1
         RETURNING {FEATURE_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(&app_row.applicant_address)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(updated))
}

async fn submit_feature_pr(
    State(state): State<Arc<AppState>>,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<SubmitFeaturePrPayload>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let query = format!(
        "UPDATE project_features
         SET status = 'submitted',
             pr_url = $2
         WHERE id = $1
         RETURNING {FEATURE_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(payload.pr_url.trim())
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

async fn resolve_feature(
    State(state): State<Arc<AppState>>,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<ResolveFeaturePayload>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let feature = sqlx::query_as::<_, ProjectFeature>(&format!(
        "SELECT {FEATURE_COLUMNS} FROM project_features WHERE id = $1"
    ))
    .bind(feature_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let assigned = feature
        .assigned_address
        .clone()
        .ok_or(StatusCode::BAD_REQUEST)?;

    match payload.action.as_str() {
        "complete" => {
            sqlx::query(
                "UPDATE members
                 SET raw_reputation = raw_reputation + $2::NUMERIC,
                     decayed_reputation = decayed_reputation + $2::NUMERIC,
                     last_active_at = NOW()
                 WHERE LOWER(wallet_address) = LOWER($1)",
            )
            .bind(&assigned)
            .bind(&feature.auto_reputation)
            .execute(&state.db)
            .await
            .map_err(internal_error)?;

            sqlx::query(
                "INSERT INTO reputation_logs (wallet_address, amount_delta, is_mint, reason, block_number, transaction_hash)
                 VALUES ($1, $2::NUMERIC, true, $3, 0, $4)",
            )
            .bind(&assigned)
            .bind(&feature.auto_reputation)
            .bind(format!("Feature completed: {}", feature.title))
            .bind(format!("feature:{}", feature.id))
            .execute(&state.db)
            .await
            .map_err(internal_error)?;

            let updated = sqlx::query_as::<_, ProjectFeature>(&format!(
                "UPDATE project_features SET status = 'completed', settlement_tx_hash = $2, completed_at = NOW() WHERE id = $1 RETURNING {FEATURE_COLUMNS}"
            ))
            .bind(feature_id)
            .bind(payload.settlement_tx_hash)
            .fetch_one(&state.db)
            .await
            .map_err(internal_error)?;

            Ok(Json(updated))
        }
        "slash" => {
            sqlx::query(
                "UPDATE members
                 SET raw_reputation = GREATEST(0, raw_reputation - $2::NUMERIC),
                     decayed_reputation = GREATEST(0, decayed_reputation - $2::NUMERIC)
                 WHERE LOWER(wallet_address) = LOWER($1)",
            )
            .bind(&assigned)
            .bind(&feature.slash_penalty)
            .execute(&state.db)
            .await
            .map_err(internal_error)?;

            sqlx::query(
                "INSERT INTO reputation_logs (wallet_address, amount_delta, is_mint, reason, block_number, transaction_hash)
                 VALUES ($1, $2::NUMERIC, false, $3, 0, $4)",
            )
            .bind(&assigned)
            .bind(&feature.slash_penalty)
            .bind(format!("Deadline/delivery slash: {}", feature.title))
            .bind(format!("slash:{}", feature.id))
            .execute(&state.db)
            .await
            .map_err(internal_error)?;

            let updated = sqlx::query_as::<_, ProjectFeature>(&format!(
                "UPDATE project_features SET status = 'slashed', completed_at = NOW() WHERE id = $1 RETURNING {FEATURE_COLUMNS}"
            ))
            .bind(feature_id)
            .fetch_one(&state.db)
            .await
            .map_err(internal_error)?;

            Ok(Json(updated))
        }
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

async fn link_github_account(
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

fn parse_github_owner_repo(repo_url: &str) -> Option<(String, String)> {
    let trimmed = repo_url.trim().trim_end_matches(".git").trim_end_matches('/');
    let after = trimmed.split("github.com/").nth(1)?;
    let mut parts = after.split('/');
    let owner = parts.next()?.trim();
    let repo = parts.next()?.trim();
    if owner.is_empty() || repo.is_empty() {
        return None;
    }
    Some((owner.to_string(), repo.to_string()))
}

async fn get_project_pulls(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<ProjectPullResponse>>, StatusCode> {
    let repo_url: Option<String> =
        sqlx::query_scalar("SELECT repo_url FROM projects WHERE id = $1")
            .bind(id)
            .fetch_optional(&state.db)
            .await
            .map_err(internal_error)?;

    let url = repo_url.ok_or(StatusCode::NOT_FOUND)?;
    let Some((owner, repo)) = parse_github_owner_repo(&url) else {
        return Ok(Json(vec![]));
    };

    let client = reqwest::Client::new();
    let gh_res = client
        .get(format!(
            "https://api.github.com/repos/{}/{}/pulls?state=all&per_page=15",
            owner, repo
        ))
        .header("User-Agent", "MeritDAO-API")
        .send()
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;

    if !gh_res.status().is_success() {
        return Ok(Json(vec![]));
    }

    let pulls: Vec<GithubPullApi> = gh_res.json().await.unwrap_or_default();
    let mapped = pulls
        .into_iter()
        .map(|p| ProjectPullResponse {
            number: p.number,
            title: p.title,
            html_url: p.html_url,
            state: p.state,
            author_login: p.user.login,
            created_at: p.created_at,
        })
        .collect();

    Ok(Json(mapped))
}

async fn get_leaderboard(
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

async fn get_proposals(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<GovernanceProposal>>, StatusCode> {
    let query = format!(
        "SELECT {PROPOSAL_COLUMNS} FROM governance_proposals ORDER BY created_at DESC LIMIT 50"
    );

    let items = sqlx::query_as::<_, GovernanceProposal>(&query)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

async fn create_member(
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

async fn create_proposal(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<CreateProposalPayload>,
) -> Result<(StatusCode, Json<GovernanceProposal>), StatusCode> {
    let onchain_id = payload
        .onchain_proposal_id
        .unwrap_or_else(|| format!("{}", chrono::Utc::now().timestamp_millis()));
    let cid = payload.description_ipfs_cid.unwrap_or_default();
    let start_block = payload.start_block.unwrap_or(1);
    let end_block = payload.end_block.unwrap_or(36100);

    let query = format!(
        "INSERT INTO governance_proposals (onchain_proposal_id, proposer, title, description_ipfs_cid, status, start_block, end_block)
         VALUES ($1, $2, $3, $4, 'Active', $5, $6)
         RETURNING {PROPOSAL_COLUMNS}"
    );

    let created = sqlx::query_as::<_, GovernanceProposal>(&query)
        .bind(onchain_id)
        .bind(payload.proposer.trim().to_lowercase())
        .bind(payload.title.trim())
        .bind(cid)
        .bind(start_block)
        .bind(end_block)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(created)))
}
