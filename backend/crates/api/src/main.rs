mod models;
mod routes;
mod state;

use axum::{
    routing::{get, patch, post},
    Router,
};
use reputation_common::Config;
use sqlx::postgres::PgPoolOptions;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::state::AppState;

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
        .route("/health", get(routes::health_handler))
        .route("/api/auth/nonce/:address", get(routes::auth::get_auth_nonce))
        .route("/api/auth/verify", post(routes::auth::verify_auth_signature))
        .route("/api/auth/me", get(routes::auth::get_auth_me))
        .route("/api/auth/social", post(routes::auth::social_login))
        .route("/api/auth/bind-wallet", post(routes::auth::bind_wallet))
        .route("/api/auth/recover-wallet", post(routes::auth::recover_wallet))
        .route("/api/github/link", post(routes::members::link_github_account))
        .route("/api/members", post(routes::members::create_member))
        .route("/api/members/:address", get(routes::members::get_member_profile))
        .route(
            "/api/members/:address/full",
            get(routes::members::get_member_full_profile),
        )
        .route(
            "/api/members/:address/role",
            patch(routes::members::update_member_role),
        )
        .route(
            "/api/contributions",
            get(routes::contributions::get_contributions)
                .post(routes::contributions::create_contribution),
        )
        .route(
            "/api/contributions/:id/review",
            patch(routes::contributions::review_contribution),
        )
        .route(
            "/api/projects",
            get(routes::projects::get_projects).post(routes::projects::create_project),
        )
        .route(
            "/api/projects/:id",
            get(routes::projects::get_project_by_id)
                .patch(routes::projects::update_project_status)
                .delete(routes::projects::delete_project),
        )
        .route(
            "/api/projects/:id/moderate",
            patch(routes::projects::moderate_project),
        )
        .route(
            "/api/projects/:id/request-deletion",
            post(routes::projects::request_project_deletion),
        )
        .route(
            "/api/projects/:id/resolve-deletion",
            post(routes::projects::resolve_project_deletion),
        )
        .route(
            "/api/projects/:id/pulls",
            get(routes::projects::get_project_pulls),
        )
        .route(
            "/api/projects/:id/features",
            get(routes::features::get_project_features)
                .post(routes::features::create_project_feature),
        )
        .route(
            "/api/features/:id/applications",
            get(routes::features::get_feature_applications),
        )
        .route(
            "/api/features/:id/apply",
            post(routes::features::apply_for_feature),
        )
        .route(
            "/api/features/:id/select",
            post(routes::features::select_feature_builder),
        )
        .route(
            "/api/features/:id/submit",
            post(routes::features::submit_feature_pr),
        )
        .route(
            "/api/features/:id/admin-verify",
            post(routes::features::admin_verify_feature),
        )
        .route(
            "/api/features/:id/challenge",
            post(routes::features::challenge_feature),
        )
        .route(
            "/api/features/:id/agree-release",
            post(routes::features::agree_feature_release),
        )
        .route(
            "/api/features/:id/resolve",
            post(routes::features::resolve_feature),
        )
        .route(
            "/api/disputes",
            get(routes::disputes::get_disputes).post(routes::disputes::create_dispute),
        )
        .route(
            "/api/disputes/:id/respond",
            post(routes::disputes::respond_dispute),
        )
        .route(
            "/api/disputes/:id/resolve",
            post(routes::disputes::resolve_dispute),
        )
        .route(
            "/api/reputation/leaderboard",
            get(routes::members::get_leaderboard),
        )
        .route(
            "/api/governance/proposals",
            get(routes::governance::get_proposals)
                .post(routes::governance::create_proposal),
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
