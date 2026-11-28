use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use reputation_common::ProjectFeature;
use std::sync::Arc;
use uuid::Uuid;

use crate::models::{
    CreateDisputePayload, DisputeRecord, ResolveDisputePayload, RespondDisputePayload,
};
use crate::state::{extract_bearer, internal_error, load_session, AppState, FEATURE_COLUMNS};

const DISPUTE_COLUMNS: &str = "id, onchain_dispute_id, contribution_onchain_id, feature_id, project_id, challenger, opened_by_role, builder_address, owner_address, reason, counter_response, stake_amount::TEXT AS stake_amount, status, resolution, resolution_notes, resolved_by, created_at, resolved_at";

pub async fn get_disputes(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<DisputeRecord>>, StatusCode> {
    let query = format!("SELECT {DISPUTE_COLUMNS} FROM disputes ORDER BY created_at DESC LIMIT 100");
    let items = sqlx::query_as::<_, DisputeRecord>(&query)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

pub async fn create_dispute(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(payload): Json<CreateDisputePayload>,
) -> Result<(StatusCode, Json<DisputeRecord>), StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    let caller = session.address.to_lowercase();

    let reason = payload.reason.trim();
    if reason.is_empty() {
        return Err(StatusCode::BAD_REQUEST);
    }

    let row: Option<(Uuid, Option<String>, String, String)> = sqlx::query_as(
        "SELECT f.project_id, f.assigned_address, p.creator_address, p.lead_address
         FROM project_features f
         JOIN projects p ON p.id = f.project_id
         WHERE f.id = $1",
    )
    .bind(payload.feature_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    let (project_id, builder_opt, creator, lead) = row.ok_or(StatusCode::NOT_FOUND)?;
    let owner_addr = if !creator.is_empty() {
        creator.to_lowercase()
    } else {
        lead.to_lowercase()
    };
    let builder_addr = builder_opt.map(|b| b.to_lowercase());

    let opened_by_role = if caller == owner_addr || caller == lead.to_lowercase() {
        "owner"
    } else if builder_addr.as_deref() == Some(caller.as_str()) {
        "builder"
    } else if session.role == "admin" {
        "admin"
    } else {
        return Err(StatusCode::FORBIDDEN);
    };

    let dispute_id = payload
        .onchain_dispute_id
        .unwrap_or_else(|| format!("0x{}", Uuid::new_v4().simple()));
    let contrib_id = format!("feature:{}", payload.feature_id);

    let created = sqlx::query_as::<_, DisputeRecord>(&format!(
        "INSERT INTO disputes (
            onchain_dispute_id, contribution_onchain_id, feature_id, project_id,
            challenger, opened_by_role, builder_address, owner_address, reason, stake_amount, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, 'Active')
         RETURNING {DISPUTE_COLUMNS}"
    ))
    .bind(dispute_id)
    .bind(contrib_id)
    .bind(payload.feature_id)
    .bind(project_id)
    .bind(&caller)
    .bind(opened_by_role)
    .bind(&builder_addr)
    .bind(&owner_addr)
    .bind(reason)
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    sqlx::query("UPDATE project_features SET status = 'disputed' WHERE id = $1")
        .bind(payload.feature_id)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    Ok((StatusCode::CREATED, Json(created)))
}

pub async fn respond_dispute(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<RespondDisputePayload>,
) -> Result<Json<DisputeRecord>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    let caller = session.address.to_lowercase();

    let response_text = payload.response.trim();
    if response_text.is_empty() {
        return Err(StatusCode::BAD_REQUEST);
    }

    let dispute = sqlx::query_as::<_, DisputeRecord>(&format!(
        "SELECT {DISPUTE_COLUMNS} FROM disputes WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let is_party = dispute.builder_address.as_deref() == Some(caller.as_str())
        || dispute.owner_address.as_deref() == Some(caller.as_str())
        || session.role == "admin";
    if !is_party {
        return Err(StatusCode::FORBIDDEN);
    }

    let updated = sqlx::query_as::<_, DisputeRecord>(&format!(
        "UPDATE disputes SET counter_response = $2 WHERE id = $1 RETURNING {DISPUTE_COLUMNS}"
    ))
    .bind(id)
    .bind(response_text)
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    Ok(Json(updated))
}

pub async fn resolve_dispute(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<ResolveDisputePayload>,
) -> Result<Json<DisputeRecord>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;

    if !matches!(session.role.as_str(), "admin" | "arbitrator") {
        return Err(StatusCode::FORBIDDEN);
    }

    let resolution = payload.resolution.trim().to_lowercase();
    if !matches!(
        resolution.as_str(),
        "builder_won" | "owner_won" | "revision_ordered"
    ) {
        return Err(StatusCode::BAD_REQUEST);
    }

    let dispute = sqlx::query_as::<_, DisputeRecord>(&format!(
        "SELECT {DISPUTE_COLUMNS} FROM disputes WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    if let Some(feature_id) = dispute.feature_id {
        let feature = sqlx::query_as::<_, ProjectFeature>(&format!(
            "SELECT {FEATURE_COLUMNS} FROM project_features WHERE id = $1"
        ))
        .bind(feature_id)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?;

        if let Some(feat) = feature {
            if let Some(ref assigned) = feat.assigned_address {
                match resolution.as_str() {
                    "builder_won" => {
                        sqlx::query(
                            "UPDATE members
                             SET raw_reputation = raw_reputation + $2::NUMERIC,
                                 decayed_reputation = decayed_reputation + $2::NUMERIC,
                                 last_active_at = NOW()
                             WHERE LOWER(wallet_address) = LOWER($1)",
                        )
                        .bind(assigned)
                        .bind(&feat.auto_reputation)
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;

                        sqlx::query(
                            "INSERT INTO reputation_logs (wallet_address, amount_delta, is_mint, reason, block_number, transaction_hash)
                             VALUES ($1, $2::NUMERIC, true, $3, 0, $4)",
                        )
                        .bind(assigned)
                        .bind(&feat.auto_reputation)
                        .bind(format!("Dispute won: {}", feat.title))
                        .bind(format!("dispute:{}", id))
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;

                        sqlx::query(
                            "UPDATE project_features SET status = 'completed', settlement_tx_hash = $2, completed_at = NOW() WHERE id = $1",
                        )
                        .bind(feature_id)
                        .bind(&payload.settlement_tx_hash)
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;
                    }
                    "owner_won" => {
                        sqlx::query(
                            "UPDATE members
                             SET raw_reputation = GREATEST(0, raw_reputation - $2::NUMERIC),
                                 decayed_reputation = GREATEST(0, decayed_reputation - $2::NUMERIC)
                             WHERE LOWER(wallet_address) = LOWER($1)",
                        )
                        .bind(assigned)
                        .bind(&feat.slash_penalty)
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;

                        sqlx::query(
                            "INSERT INTO reputation_logs (wallet_address, amount_delta, is_mint, reason, block_number, transaction_hash)
                             VALUES ($1, $2::NUMERIC, false, $3, 0, $4)",
                        )
                        .bind(assigned)
                        .bind(&feat.slash_penalty)
                        .bind(format!("Dispute lost (slashed): {}", feat.title))
                        .bind(format!("dispute-slash:{}", id))
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;

                        sqlx::query(
                            "UPDATE project_features SET status = 'slashed', completed_at = NOW() WHERE id = $1",
                        )
                        .bind(feature_id)
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;
                    }
                    "revision_ordered" => {
                        sqlx::query(
                            "UPDATE project_features
                             SET status = 'in_progress',
                                 due_at = GREATEST(COALESCE(due_at, NOW()), NOW()) + interval '3 days',
                                 cooldown_ends_at = NULL,
                                 owner_approved_release = false,
                                 builder_approved_release = false
                             WHERE id = $1",
                        )
                        .bind(feature_id)
                        .execute(&state.db)
                        .await
                        .map_err(internal_error)?;
                    }
                    _ => {}
                }
            }
        }
    }

    let updated = sqlx::query_as::<_, DisputeRecord>(&format!(
        "UPDATE disputes
         SET status = 'Resolved',
             resolution = $2,
             resolution_notes = $3,
             resolved_by = $4,
             resolved_at = NOW()
         WHERE id = $1
         RETURNING {DISPUTE_COLUMNS}"
    ))
    .bind(id)
    .bind(&resolution)
    .bind(&payload.notes)
    .bind(&session.address)
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    Ok(Json(updated))
}
