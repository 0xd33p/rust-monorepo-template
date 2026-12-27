use axum::{Json, Router, extract::State, routing::get};
use serde::Serialize;

use crate::{error::AppError, state::AppState};

#[derive(Serialize)]
struct Status {
    status: &'static str,
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/ready", get(ready))
}

async fn health() -> Json<Status> {
    Json(Status { status: "ok" })
}

async fn ready(State(state): State<AppState>) -> Result<Json<Status>, AppError> {
    sqlx::query("SELECT 1")
        .execute(&state.pool)
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "readiness database check failed");
            AppError::service_unavailable()
        })?;

    Ok(Json(Status { status: "ok" }))
}
