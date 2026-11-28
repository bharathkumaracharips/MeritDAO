use axum::http::{HeaderMap, StatusCode};
use reputation_common::Config;
use serde::Serialize;
use sqlx::PgPool;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

use crate::models::AuthSessionResponse;

pub const MEMBER_COLUMNS: &str = "id, wallet_address, identity_nullifier, status, role, github_username, github_id, github_avatar_url, social_provider, social_id, social_handle, avatar_url, raw_reputation::TEXT AS raw_reputation, decayed_reputation::TEXT AS decayed_reputation, delegated_to, registered_at, last_active_at";
pub const PROJECT_COLUMNS: &str = "id, slug, name, description, repo_url, lead_address, creator_address, status, min_bounty_eth::TEXT AS min_bounty_eth, max_bounty_eth::TEXT AS max_bounty_eth, admin_reviewed_by, rejection_reason, deletion_reason, deletion_requested_at, proof_tree_root_hash, onchain_tree_tx, category_id, base_reward::TEXT AS base_reward, max_reward_cap::TEXT AS max_reward_cap, min_quality_bps, max_quality_bps, min_impact_bps, max_impact_bps, created_at";
pub const FEATURE_COLUMNS: &str = "id, project_id, title, requirements, difficulty, bounty_amount::TEXT AS bounty_amount, auto_reputation::TEXT AS auto_reputation, slash_penalty::TEXT AS slash_penalty, deadline_days, status, assigned_address, assigned_at, due_at, pr_url, pr_commit_sha, admin_pr_verified, admin_verified_by, admin_verified_at, onchain_proof_tx, owner_challenge_reason, challenged_at, cooldown_hours, cooldown_ends_at, owner_approved_release, builder_approved_release, escrow_funded, escrow_tx_hash, settlement_tx_hash, completed_at, created_at";
pub const APPLICATION_COLUMNS: &str = "id, feature_id, applicant_address, applicant_rep_snapshot::TEXT AS applicant_rep_snapshot, applicant_social_handle, pitch, status, created_at";
pub const CONTRIBUTION_COLUMNS: &str = "id, onchain_id, contributor_address, category_id, evidence_hash, ipfs_metadata_uri, status, quality_multiplier_bps, impact_multiplier_bps, calculated_reputation::TEXT AS calculated_reputation, eas_attestation_uid, project_id, rejection_reason, submitted_at, finalized_at";
pub const PROPOSAL_COLUMNS: &str = "id, onchain_proposal_id, proposer, title, description_ipfs_cid, for_votes::TEXT AS for_votes, against_votes::TEXT AS against_votes, abstain_votes::TEXT AS abstain_votes, status, start_block, end_block, eta_timelock, created_at";

#[derive(Clone, sqlx::FromRow)]
pub struct SessionInfo {
    pub address: String,
    pub role: String,
}

#[derive(Clone, Serialize)]
pub struct SocialSessionInfo {
    pub social_token: String,
    pub social_provider: String,
    pub social_id: String,
    pub social_handle: String,
    pub avatar_url: Option<String>,
    pub bound_wallet: Option<String>,
    pub role: Option<String>,
    pub auth_session: Option<AuthSessionResponse>,
}

#[derive(sqlx::FromRow)]
struct DbSocialSession {
    social_token: String,
    social_provider: String,
    social_id: String,
    social_handle: String,
    avatar_url: Option<String>,
}

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub _config: Config,
    pub nonces: Arc<RwLock<HashMap<String, String>>>,
    pub sessions: Arc<RwLock<HashMap<String, SessionInfo>>>,
    pub social_sessions: Arc<RwLock<HashMap<String, SocialSessionInfo>>>,
    pub admin_wallets: Vec<String>,
}

pub fn internal_error(err: sqlx::Error) -> StatusCode {
    tracing::error!(error = %err, "Database query failed");
    StatusCode::INTERNAL_SERVER_ERROR
}

pub fn extract_bearer(headers: &HeaderMap) -> Result<String, StatusCode> {
    headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|s| s.to_string())
        .ok_or(StatusCode::UNAUTHORIZED)
}

pub async fn save_session(
    state: &AppState,
    token: &str,
    address: &str,
    role: &str,
) -> Result<(), StatusCode> {
    state.sessions.write().await.insert(
        token.to_string(),
        SessionInfo {
            address: address.to_string(),
            role: role.to_string(),
        },
    );
    sqlx::query(
        "INSERT INTO auth_sessions (token, address, role) VALUES ($1, $2, $3)
         ON CONFLICT (token) DO UPDATE SET address = EXCLUDED.address, role = EXCLUDED.role",
    )
    .bind(token)
    .bind(address)
    .bind(role)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;
    Ok(())
}

pub async fn load_session(state: &AppState, token: &str) -> Result<SessionInfo, StatusCode> {
    if let Some(s) = state.sessions.read().await.get(token).cloned() {
        return Ok(s);
    }
    let db_session = sqlx::query_as::<_, SessionInfo>(
        "SELECT address, role FROM auth_sessions WHERE token = $1",
    )
    .bind(token)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::UNAUTHORIZED)?;

    state
        .sessions
        .write()
        .await
        .insert(token.to_string(), db_session.clone());
    Ok(db_session)
}

pub async fn save_social_session(
    state: &AppState,
    info: &SocialSessionInfo,
) -> Result<(), StatusCode> {
    state
        .social_sessions
        .write()
        .await
        .insert(info.social_token.clone(), info.clone());
    sqlx::query(
        "INSERT INTO social_sessions (social_token, social_provider, social_id, social_handle, avatar_url)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (social_token) DO UPDATE
         SET social_provider = EXCLUDED.social_provider,
             social_id = EXCLUDED.social_id,
             social_handle = EXCLUDED.social_handle,
             avatar_url = EXCLUDED.avatar_url",
    )
    .bind(&info.social_token)
    .bind(&info.social_provider)
    .bind(&info.social_id)
    .bind(&info.social_handle)
    .bind(&info.avatar_url)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;
    Ok(())
}

pub async fn load_social_session(
    state: &AppState,
    social_token: &str,
) -> Result<SocialSessionInfo, StatusCode> {
    if let Some(s) = state.social_sessions.read().await.get(social_token).cloned() {
        return Ok(s);
    }
    let row = sqlx::query_as::<_, DbSocialSession>(
        "SELECT social_token, social_provider, social_id, social_handle, avatar_url
         FROM social_sessions WHERE social_token = $1",
    )
    .bind(social_token)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::UNAUTHORIZED)?;

    let info = SocialSessionInfo {
        social_token: row.social_token,
        social_provider: row.social_provider,
        social_id: row.social_id,
        social_handle: row.social_handle,
        avatar_url: row.avatar_url,
        bound_wallet: None,
        role: None,
        auth_session: None,
    };
    state
        .social_sessions
        .write()
        .await
        .insert(social_token.to_string(), info.clone());
    Ok(info)
}
