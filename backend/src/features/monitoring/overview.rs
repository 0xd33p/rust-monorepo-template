use axum::{
    Json, Router,
    extract::State,
    http::header::CACHE_CONTROL,
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::{SecondsFormat, Utc};
use serde::Serialize;

use crate::{
    features::rbac::{MonitoringRead, PermissionUser},
    state::AppState,
};

pub fn router() -> Router<AppState> {
    Router::new().route("/monitoring/overview", get(overview))
}

async fn overview(
    _permission: PermissionUser<MonitoringRead>,
    State(state): State<AppState>,
) -> Response {
    let database_ready = sqlx::query_scalar::<_, i32>("select 1")
        .fetch_one(&state.pool)
        .await
        .is_ok();
    let snapshot = state.monitoring.snapshot();
    let uptime_seconds = state.monitoring.uptime_seconds();
    let request_rate = if uptime_seconds > 0.0 {
        snapshot.requests_total as f64 / uptime_seconds
    } else {
        0.0
    };
    let rate_5xx = ratio(snapshot.count_5xx, snapshot.requests_total);
    let endpoints = snapshot
        .endpoints
        .into_iter()
        .map(|endpoint| EndpointPerformance {
            method: endpoint.method,
            route: endpoint.route,
            requests: endpoint.requests,
            p95_latency_ms: millis(endpoint.p95_seconds),
            rate_5xx: ratio(endpoint.count_5xx, endpoint.requests),
            count_429: endpoint.count_429,
        })
        .collect();

    let body = OverviewResponse {
        collected_at: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
        service: ServiceStatus {
            status: if database_ready { "ok" } else { "degraded" },
            version: env!("CARGO_PKG_VERSION"),
            uptime_seconds: round(uptime_seconds, 3),
            database_ready,
        },
        http: HttpKpis {
            request_rate: round(request_rate, 3),
            latency_ms: LatencyPercentiles {
                p50: millis(snapshot.p50_seconds),
                p95: millis(snapshot.p95_seconds),
                p99: millis(snapshot.p99_seconds),
            },
            rate_5xx: round(rate_5xx, 4),
            in_flight_requests: snapshot.in_flight,
            count_429: snapshot.count_429,
        },
        endpoints,
    };

    ([(CACHE_CONTROL, "no-store")], Json(body)).into_response()
}

#[derive(Serialize)]
struct OverviewResponse {
    collected_at: String,
    service: ServiceStatus,
    http: HttpKpis,
    endpoints: Vec<EndpointPerformance>,
}

#[derive(Serialize)]
struct ServiceStatus {
    status: &'static str,
    version: &'static str,
    uptime_seconds: f64,
    database_ready: bool,
}

#[derive(Serialize)]
struct HttpKpis {
    request_rate: f64,
    latency_ms: LatencyPercentiles,
    rate_5xx: f64,
    in_flight_requests: u64,
    count_429: u64,
}

#[derive(Serialize)]
struct LatencyPercentiles {
    p50: f64,
    p95: f64,
    p99: f64,
}

#[derive(Serialize)]
struct EndpointPerformance {
    method: String,
    route: String,
    requests: u64,
    p95_latency_ms: f64,
    rate_5xx: f64,
    count_429: u64,
}

fn ratio(part: u64, total: u64) -> f64 {
    if total == 0 {
        0.0
    } else {
        part as f64 / total as f64
    }
}

fn millis(seconds: f64) -> f64 {
    round(seconds * 1000.0, 3)
}

fn round(value: f64, decimals: i32) -> f64 {
    let factor = 10_f64.powi(decimals);
    (value * factor).round() / factor
}
