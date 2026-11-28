use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use reputation_common::{FeatureApplication, Member, Project, ProjectFeature};
use std::sync::Arc;
use uuid::Uuid;

use crate::models::{
    AdminVerifyFeaturePayload, ApplyFeaturePayload, ChallengeFeaturePayload, CreateFeaturePayload,
    ResolveFeaturePayload, SelectBuilderPayload, SubmitFeaturePrPayload,
};
use crate::state::{
    extract_bearer, internal_error, load_session, AppState, APPLICATION_COLUMNS, FEATURE_COLUMNS,
    MEMBER_COLUMNS, PROJECT_COLUMNS,
};

fn calculate_difficulty_reputation(
    difficulty: &str,
) -> Result<(&'static str, &'static str), StatusCode> {
    match difficulty.trim().to_lowercase().as_str() {
        "easy" => Ok(("150", "50")),
        "medium" => Ok(("400", "150")),
        "hard" => Ok(("850", "350")),
        "critical" => Ok(("1500", "650")),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

pub async fn get_project_features(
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

pub async fn create_project_feature(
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

pub async fn get_feature_applications(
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

pub async fn apply_for_feature(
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

pub async fn select_feature_builder(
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

pub async fn submit_feature_pr(
    State(state): State<Arc<AppState>>,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<SubmitFeaturePrPayload>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let commit_sha = payload
        .pr_commit_sha
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    let query = format!(
        "UPDATE project_features
         SET status = 'submitted',
             pr_url = $2,
             pr_commit_sha = COALESCE($3, pr_commit_sha),
             admin_pr_verified = false,
             owner_challenge_reason = NULL
         WHERE id = $1
         RETURNING {FEATURE_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(payload.pr_url.trim())
        .bind(commit_sha)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

pub async fn admin_verify_feature(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<AdminVerifyFeaturePayload>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    if session.role != "admin" {
        return Err(StatusCode::FORBIDDEN);
    }

    let commit_sha = payload
        .pr_commit_sha
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());
    let proof_tx = payload
        .onchain_proof_tx
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    let query = format!(
        "UPDATE project_features
         SET status = 'admin_verified',
             admin_pr_verified = true,
             admin_verified_by = $2,
             admin_verified_at = NOW(),
             pr_commit_sha = COALESCE($3, pr_commit_sha),
             onchain_proof_tx = COALESCE($4, onchain_proof_tx),
             cooldown_ends_at = NOW() + make_interval(hours => cooldown_hours),
             owner_approved_release = false,
             builder_approved_release = false
         WHERE id = $1
         RETURNING {FEATURE_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(session.address)
        .bind(commit_sha)
        .bind(proof_tx)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

pub async fn challenge_feature(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(feature_id): Path<Uuid>,
    Json(payload): Json<ChallengeFeaturePayload>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    let reason = payload.reason.trim();
    if reason.is_empty() {
        return Err(StatusCode::BAD_REQUEST);
    }

    let project_creator: Option<(String, String)> = sqlx::query_as(
        "SELECT p.creator_address, p.lead_address
         FROM project_features f
         JOIN projects p ON p.id = f.project_id
         WHERE f.id = $1",
    )
    .bind(feature_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    let (creator, lead) = project_creator.ok_or(StatusCode::NOT_FOUND)?;
    let caller = session.address.to_lowercase();
    if session.role != "admin"
        && caller != creator.to_lowercase()
        && caller != lead.to_lowercase()
    {
        return Err(StatusCode::FORBIDDEN);
    }

    let query = format!(
        "UPDATE project_features
         SET status = 'challenged',
             owner_challenge_reason = $2,
             challenged_at = NOW()
         WHERE id = $1
         RETURNING {FEATURE_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(reason)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(updated))
}

pub async fn agree_feature_release(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(feature_id): Path<Uuid>,
) -> Result<Json<ProjectFeature>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    let caller = session.address.to_lowercase();

    let row: Option<(Option<String>, String, String)> = sqlx::query_as(
        "SELECT f.assigned_address, p.creator_address, p.lead_address
         FROM project_features f
         JOIN projects p ON p.id = f.project_id
         WHERE f.id = $1",
    )
    .bind(feature_id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?;

    let (assigned, creator, lead) = row.ok_or(StatusCode::NOT_FOUND)?;
    let is_owner = caller == creator.to_lowercase() || caller == lead.to_lowercase();
    let is_builder = assigned
        .as_deref()
        .map(|a| a.to_lowercase() == caller)
        .unwrap_or(false);

    if !is_owner && !is_builder {
        return Err(StatusCode::FORBIDDEN);
    }

    let query = format!(
        "UPDATE project_features
         SET owner_approved_release = owner_approved_release OR $2,
             builder_approved_release = builder_approved_release OR $3
         WHERE id = $1
         RETURNING {FEATURE_COLUMNS}"
    );

    let updated = sqlx::query_as::<_, ProjectFeature>(&query)
        .bind(feature_id)
        .bind(is_owner)
        .bind(is_builder)
        .fetch_one(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(updated))
}

pub async fn resolve_feature(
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
            // Enforce cooldown period unless BOTH parties agreed to instant release
            let mutual_agreed = feature.owner_approved_release && feature.builder_approved_release;
            if !mutual_agreed {
                if let Some(ends_at) = feature.cooldown_ends_at {
                    if chrono::Utc::now() < ends_at {
                        return Err(StatusCode::CONFLICT);
                    }
                }
            }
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
        "cancel_compensate" => {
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
            .bind(format!("Project cancelled — builder compensated: {}", feature.title))
            .bind(format!("cancel-comp:{}", feature.id))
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
        "cancel_refund" => {
            let updated = sqlx::query_as::<_, ProjectFeature>(&format!(
                "UPDATE project_features SET status = 'cancelled', completed_at = NOW() WHERE id = $1 RETURNING {FEATURE_COLUMNS}"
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
