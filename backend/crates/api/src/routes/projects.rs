use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use reputation_common::Project;
use std::sync::Arc;
use uuid::Uuid;

use crate::models::{
    CreateProjectPayload, GithubPullApi, ModerateProjectPayload, ProjectPullResponse,
    RequestProjectDeletionPayload, ResolveProjectDeletionPayload, UpdateProjectStatusPayload,
};
use crate::state::{extract_bearer, internal_error, load_session, AppState, PROJECT_COLUMNS};

pub async fn get_projects(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<Project>>, StatusCode> {
    let query = format!("SELECT {PROJECT_COLUMNS} FROM projects ORDER BY created_at DESC");
    let items = sqlx::query_as::<_, Project>(&query)
        .fetch_all(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(Json(items))
}

pub async fn get_project_by_id(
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

pub async fn create_project(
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

    let project_id = payload.id.unwrap_or_else(Uuid::new_v4);
    let query = format!(
        "INSERT INTO projects (
            id, slug, name, description, repo_url, lead_address, creator_address, status,
            min_bounty_eth, max_bounty_eth, proof_tree_root_hash, onchain_tree_tx,
            category_id, base_reward, max_reward_cap,
            min_quality_bps, max_quality_bps, min_impact_bps, max_impact_bps
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending_approval', $8::NUMERIC, $9::NUMERIC, $10, $11, $12, $13::NUMERIC, $14::NUMERIC, $15, $16, $17, $18)
         RETURNING {PROJECT_COLUMNS}"
    );
    let created = sqlx::query_as::<_, Project>(&query)
        .bind(project_id)
        .bind(payload.slug.trim())
        .bind(payload.name.trim())
        .bind(payload.description.trim())
        .bind(payload.repo_url.unwrap_or_default().trim().to_string())
        .bind(lead.trim().to_string())
        .bind(creator)
        .bind(min_bounty)
        .bind(max_bounty)
        .bind(payload.proof_tree_root_hash)
        .bind(payload.onchain_tree_tx)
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

pub async fn moderate_project(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<ModerateProjectPayload>,
) -> Result<Json<Project>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;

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

pub async fn update_project_status(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateProjectStatusPayload>,
) -> Result<Json<Project>, StatusCode> {
    let query =
        format!("UPDATE projects SET status = $2 WHERE id = $1 RETURNING {PROJECT_COLUMNS}");
    let updated = sqlx::query_as::<_, Project>(&query)
        .bind(id)
        .bind(payload.status)
        .fetch_optional(&state.db)
        .await
        .map_err(internal_error)?
        .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(updated))
}

pub async fn delete_project(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    let caller = session.address.to_lowercase();

    let project = sqlx::query_as::<_, Project>(&format!(
        "SELECT {PROJECT_COLUMNS} FROM projects WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let is_owner = caller == project.creator_address.to_lowercase()
        || caller == project.lead_address.to_lowercase();
    if session.role != "admin" && !is_owner {
        return Err(StatusCode::FORBIDDEN);
    }

    let active_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM project_features
         WHERE project_id = $1
         AND status IN ('in_progress', 'submitted', 'admin_verified', 'challenged', 'disputed')",
    )
    .bind(id)
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    if active_count > 0 {
        return Err(StatusCode::CONFLICT);
    }

    sqlx::query("DELETE FROM projects WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await
        .map_err(internal_error)?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn request_project_deletion(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<RequestProjectDeletionPayload>,
) -> Result<Json<Project>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    let caller = session.address.to_lowercase();

    let reason = payload.reason.trim();
    if reason.is_empty() {
        return Err(StatusCode::BAD_REQUEST);
    }

    let project = sqlx::query_as::<_, Project>(&format!(
        "SELECT {PROJECT_COLUMNS} FROM projects WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .map_err(internal_error)?
    .ok_or(StatusCode::NOT_FOUND)?;

    let is_owner = caller == project.creator_address.to_lowercase()
        || caller == project.lead_address.to_lowercase();
    if session.role != "admin" && !is_owner {
        return Err(StatusCode::FORBIDDEN);
    }

    // Freeze any open features so no new builders apply while deletion is pending
    sqlx::query(
        "UPDATE project_features SET status = 'cancelled' WHERE project_id = $1 AND status = 'open_for_applications'",
    )
    .bind(id)
    .execute(&state.db)
    .await
    .map_err(internal_error)?;

    let updated = sqlx::query_as::<_, Project>(&format!(
        "UPDATE projects
         SET status = 'deletion_requested',
             deletion_reason = $2,
             deletion_requested_at = NOW()
         WHERE id = $1
         RETURNING {PROJECT_COLUMNS}"
    ))
    .bind(id)
    .bind(reason)
    .fetch_one(&state.db)
    .await
    .map_err(internal_error)?;

    Ok(Json(updated))
}

pub async fn resolve_project_deletion(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(id): Path<Uuid>,
    Json(payload): Json<ResolveProjectDeletionPayload>,
) -> Result<Json<Project>, StatusCode> {
    let token = extract_bearer(&headers)?;
    let session = load_session(&state, &token).await?;
    if session.role != "admin" {
        return Err(StatusCode::FORBIDDEN);
    }

    match payload.action.as_str() {
        "approve_archive" => {
            let active_count: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM project_features
                 WHERE project_id = $1
                 AND status IN ('in_progress', 'submitted', 'admin_verified', 'challenged', 'disputed')",
            )
            .bind(id)
            .fetch_one(&state.db)
            .await
            .map_err(internal_error)?;

            if active_count > 0 {
                return Err(StatusCode::CONFLICT);
            }

            let updated = sqlx::query_as::<_, Project>(&format!(
                "UPDATE projects SET status = 'archived' WHERE id = $1 RETURNING {PROJECT_COLUMNS}"
            ))
            .bind(id)
            .fetch_optional(&state.db)
            .await
            .map_err(internal_error)?
            .ok_or(StatusCode::NOT_FOUND)?;

            Ok(Json(updated))
        }
        "reject_request" => {
            sqlx::query(
                "UPDATE project_features SET status = 'open_for_applications' WHERE project_id = $1 AND status = 'cancelled' AND assigned_address IS NULL",
            )
            .bind(id)
            .execute(&state.db)
            .await
            .map_err(internal_error)?;

            let updated = sqlx::query_as::<_, Project>(&format!(
                "UPDATE projects
                 SET status = 'published',
                     deletion_reason = NULL,
                     deletion_requested_at = NULL
                 WHERE id = $1
                 RETURNING {PROJECT_COLUMNS}"
            ))
            .bind(id)
            .fetch_optional(&state.db)
            .await
            .map_err(internal_error)?
            .ok_or(StatusCode::NOT_FOUND)?;

            Ok(Json(updated))
        }
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

fn parse_github_owner_repo(repo_url: &str) -> Option<(String, String)> {
    let trimmed = repo_url
        .trim()
        .trim_end_matches(".git")
        .trim_end_matches('/');
    let after = trimmed.split("github.com/").nth(1)?;
    let mut parts = after.split('/');
    let owner = parts.next()?.trim();
    let repo = parts.next()?.trim();
    if owner.is_empty() || repo.is_empty() {
        return None;
    }
    Some((owner.to_string(), repo.to_string()))
}

pub async fn get_project_pulls(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<ProjectPullResponse>>, StatusCode> {
    let repo_url: Option<String> = sqlx::query_scalar("SELECT repo_url FROM projects WHERE id = $1")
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
