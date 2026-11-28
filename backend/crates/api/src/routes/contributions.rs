use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use reputation_common::Contribution;
use std::sync::Arc;
use uuid::Uuid;

use crate::models::{CreateContributionPayload, Pagination, ReviewContributionPayload};
use crate::state::{internal_error, AppState, CONTRIBUTION_COLUMNS};

pub async fn get_contributions(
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

pub async fn create_contribution(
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

pub async fn review_contribution(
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
