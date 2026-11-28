use axum::{extract::State, http::StatusCode, Json};
use reputation_common::GovernanceProposal;
use std::sync::Arc;

use crate::models::CreateProposalPayload;
use crate::state::{internal_error, AppState, PROPOSAL_COLUMNS};

pub async fn get_proposals(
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

pub async fn create_proposal(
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
