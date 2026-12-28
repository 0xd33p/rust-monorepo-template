mod response;

use axum::{
    Json, Router,
    extract::{Query, State, rejection::QueryRejection},
    http::header::CACHE_CONTROL,
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::SecondsFormat;
use serde::Deserialize;

use super::HistoryWindow;
use crate::{
    error::AppError,
    features::rbac::{MonitoringRead, PermissionUser},
    state::AppState,
};

use response::OverviewResponse;

pub fn router() -> Router<AppState> {
    Router::new().route("/monitoring/overview", get(overview))
}

#[derive(Deserialize)]
struct OverviewQuery {
    window: Option<String>,
}

async fn overview(
    _permission: PermissionUser<MonitoringRead>,
    State(state): State<AppState>,
    query: Result<Query<OverviewQuery>, QueryRejection>,
) -> Result<Response, AppError> {
    let Query(query) = query.map_err(|_| AppError::validation_error("window"))?;
    let window = match query.window.as_deref() {
        Some(value) => {
            HistoryWindow::parse(value).ok_or_else(|| AppError::validation_error("window"))?
        }
        None => HistoryWindow::FiveMinutes,
    };
    let database_ready = sqlx::query_scalar::<_, i32>("select 1")
        .fetch_one(&state.pool)
        .await
        .is_ok();
    let resources = state.monitoring.resources();
    let snapshot = state.monitoring.snapshot();
    let uptime_seconds = state.monitoring.uptime_seconds();
    let now = state.monitoring.now();
    let view = state.monitoring.window(window, now);

    let body = OverviewResponse::new(
        now.to_rfc3339_opts(SecondsFormat::Millis, true),
        window,
        database_ready,
        uptime_seconds,
        &snapshot,
        &view,
        resources,
    );

    Ok(([(CACHE_CONTROL, "no-store")], Json(body)).into_response())
}
