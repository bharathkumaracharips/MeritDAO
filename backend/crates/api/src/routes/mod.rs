pub mod auth;
pub mod contributions;
pub mod disputes;
pub mod features;
pub mod governance;
pub mod members;
pub mod projects;

use axum::{response::IntoResponse, Json};

use crate::models::HealthResponse;

pub async fn health_handler() -> impl IntoResponse {
    Json(HealthResponse {
        status: "ok",
        timestamp: chrono::Utc::now(),
    })
}
