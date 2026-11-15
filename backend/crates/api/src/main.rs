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
    tracing::info!("Reputation DAO API listening on {}", addr);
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

async fn get_member_profile(
    State(state): State<Arc<AppState>>,
    Path(address): Path<String>,
) -> Result<Json<Member>, StatusCode> {
    let member = sqlx::query_as::<_, Member>(
        "SELECT * FROM members WHERE LOWER(wallet_address) = LOWER($1)"
    )
    .bind(address)
    .fetch_optional(&state.db)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    .ok_or(StatusCode::NOT_FOUND)?;

    Ok(Json(member))
}

async fn get_contributions(
    State(state): State<Arc<AppState>>,
    Query(pagination): Query<Pagination>,
) -> Result<Json<Vec<Contribution>>, StatusCode> {
    let limit = pagination.limit.unwrap_or(20).min(100);
    let offset = (pagination.page.unwrap_or(1) - 1) * limit;

    let items = sqlx::query_as::<_, Contribution>(
        "SELECT * FROM contributions ORDER BY submitted_at DESC LIMIT $1 OFFSET $2"
    )
    .bind(limit)
    .bind(offset)
    .fetch_all(&state.db)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(items))
}

async fn get_leaderboard(
    State(state): State<Arc<AppState>>,
    Query(pagination): Query<Pagination>,
) -> Result<Json<Vec<Member>>, StatusCode> {
    let limit = pagination.limit.unwrap_or(50).min(100);
    let offset = (pagination.page.unwrap_or(1) - 1) * limit;

    let items = sqlx::query_as::<_, Member>(
        "SELECT * FROM members ORDER BY decayed_reputation DESC LIMIT $1 OFFSET $2"
    )
    .bind(limit)
    .bind(offset)
    .fetch_all(&state.db)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(items))
}

async fn get_proposals(
    State(state): State<Arc<AppState>>,
) -> Result<Json<Vec<GovernanceProposal>>, StatusCode> {
    let items = sqlx::query_as::<_, GovernanceProposal>(
        "SELECT * FROM governance_proposals ORDER BY created_at DESC LIMIT 50"
    )
    .fetch_all(&state.db)
    .await
    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Json(items))
}
