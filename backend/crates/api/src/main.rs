use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use reputation_common::{Config, Member, Contribution, ReputationLog, GovernanceProposal};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, postgres::PgPoolOptions};
use std::sync::Arc;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[derive(Clone)]
struct AppState {
    db: PgPool,
    config: Config,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    timestamp: chrono::DateTime<chrono::Utc>,
}

#[derive(Deserialize)]
struct Pagination {
    page: Option<i64>,
    limit: Option<i64>,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env()?;
    tracing::info!("Connecting to database at {}", config.database_url);

    let db = PgPoolOptions::new()
        .max_connections(20)
        .connect_lazy(&config.database_url)?;

    let state = Arc::new(AppState { db, config: config.clone() });

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    let app = Router::new()
        .route("/health", get(health_handler))
        .route("/api/members/:address", get(get_member_profile))
        .route("/api/contributions", get(get_contributions))
        .route("/api/reputation/leaderboard", get(get_leaderboard))
        .route("/api/governance/proposals", get(get_proposals))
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

const MEMBER_COLUMNS: &str = "id, wallet_address, identity_nullifier, status, raw_reputation::TEXT AS raw_reputation, decayed_reputation::TEXT AS decayed_reputation, delegated_to, registered_at, last_active_at";
const CONTRIBUTION_COLUMNS: &str = "id, onchain_id, contributor_address, category_id, evidence_hash, ipfs_metadata_uri, status, quality_multiplier_bps, impact_multiplier_bps, calculated_reputation::TEXT AS calculated_reputation, eas_attestation_uid, submitted_at, finalized_at";
const PROPOSAL_COLUMNS: &str = "id, onchain_proposal_id, proposer, title, description_ipfs_cid, for_votes::TEXT AS for_votes, against_votes::TEXT AS against_votes, abstain_votes::TEXT AS abstain_votes, status, start_block, end_block, eta_timelock, created_at";

fn internal_error(err: sqlx::Error) -> StatusCode {
    tracing::error!(error = %err, "Database query failed");
    StatusCode::INTERNAL_SERVER_ERROR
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
