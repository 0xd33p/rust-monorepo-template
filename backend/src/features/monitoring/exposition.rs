use axum::{
    Router,
    extract::State,
    http::header::CONTENT_TYPE,
    response::{IntoResponse, Response},
    routing::get,
};

use super::Monitoring;
use crate::error::AppError;

const METRICS_CONTENT_TYPE: &str = "text/plain; version=0.0.4; charset=utf-8";

pub fn router(monitoring: Monitoring) -> Router {
    Router::new()
        .route("/metrics", get(metrics))
        .with_state(monitoring)
}

async fn metrics(State(monitoring): State<Monitoring>) -> Result<Response, AppError> {
    let body = monitoring.render().map_err(|error| {
        tracing::error!(error = %error, "failed to encode application metrics");
        AppError::internal()
    })?;
    Ok(([(CONTENT_TYPE, METRICS_CONTENT_TYPE)], body).into_response())
}
