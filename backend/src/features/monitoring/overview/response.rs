use chrono::{DateTime, SecondsFormat, Utc};
use serde::Serialize;

use super::super::round;
use super::super::{
    HistoryWindow, Monitoring,
    alerts::{Alert, AlertInput, compute},
    buckets::Buckets,
    history::{WindowView, ratio},
    resources::ResourcesSnapshot,
    snapshot::HttpSnapshot,
};
use super::millis;
use super::performance::{
    DatabaseOperationTelemetry, DatabaseTelemetry, EndpointPerformance, PoolTelemetry,
    ProcessTelemetry, SeriesPoint,
};
use super::telemetry::{AuthTelemetry, BackgroundTaskTelemetry};

#[derive(Serialize)]
pub(super) struct OverviewResponse {
    collected_at: String,
    window: &'static str,
    service: ServiceStatus,
    http: HttpKpis,
    window_kpis: HttpKpis,
    series: Vec<SeriesPoint>,
    process: ProcessTelemetry,
    database: DatabaseTelemetry,
    endpoints: Vec<EndpointPerformance>,
    auth: AuthTelemetry,
    background_tasks: Vec<BackgroundTaskTelemetry>,
    alerts: Vec<Alert>,
}

pub(super) struct OverviewInput<'a> {
    pub now: DateTime<Utc>,
    pub window: HistoryWindow,
    pub database_ready: bool,
    pub uptime_seconds: f64,
    pub snapshot: &'a HttpSnapshot,
    pub view: &'a WindowView,
    pub resources: ResourcesSnapshot,
    pub monitoring: &'a Monitoring,
}

impl OverviewResponse {
    pub(super) fn new(input: OverviewInput<'_>) -> Self {
        let OverviewInput {
            now,
            window,
            database_ready,
            uptime_seconds,
            snapshot,
            view,
            resources,
            monitoring,
        } = input;
        let background_tasks = monitoring.background_tasks();
        let alerts = compute(AlertInput {
            database_ready,
            requests_total: snapshot.requests_total,
            count_5xx: snapshot.count_5xx,
            p95_seconds: snapshot.p95_seconds,
            pool_utilization: resources.pool.and_then(|pool| pool.utilization()),
            cpu_ratio: resources.process.cpu_ratio,
            background_tasks: &background_tasks,
            now,
        });
        Self {
            collected_at: now.to_rfc3339_opts(SecondsFormat::Millis, true),
            window: window.as_str(),
            service: ServiceStatus {
                status: if database_ready { "ok" } else { "degraded" },
                version: env!("CARGO_PKG_VERSION"),
                uptime_seconds: round(uptime_seconds, 3),
                database_ready,
            },
            http: HttpKpis::live(snapshot, uptime_seconds),
            window_kpis: HttpKpis::windowed(view, window),
            series: view.points.iter().map(SeriesPoint::from_sample).collect(),
            process: ProcessTelemetry::from_sample(resources.process),
            database: DatabaseTelemetry {
                pool: resources.pool.map(PoolTelemetry::from_sample),
                operations: monitoring
                    .database_operations()
                    .iter()
                    .map(DatabaseOperationTelemetry::from_snapshot)
                    .collect(),
            },
            endpoints: snapshot
                .endpoints
                .iter()
                .map(EndpointPerformance::from_snapshot)
                .collect(),
            auth: AuthTelemetry::from_monitoring(monitoring),
            background_tasks: background_tasks
                .iter()
                .map(BackgroundTaskTelemetry::from_snapshot)
                .collect(),
            alerts,
        }
    }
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

impl HttpKpis {
    fn live(snapshot: &HttpSnapshot, uptime_seconds: f64) -> Self {
        let request_rate = if uptime_seconds > 0.0 {
            snapshot.requests_total as f64 / uptime_seconds
        } else {
            0.0
        };
        Self {
            request_rate: round(request_rate, 3),
            latency_ms: LatencyPercentiles {
                p50: millis(snapshot.p50_seconds),
                p95: millis(snapshot.p95_seconds),
                p99: millis(snapshot.p99_seconds),
            },
            rate_5xx: round(ratio(snapshot.count_5xx, snapshot.requests_total), 4),
            in_flight_requests: snapshot.in_flight,
            count_429: snapshot.count_429,
        }
    }

    fn windowed(view: &WindowView, window: HistoryWindow) -> Self {
        if view.points.is_empty() {
            return Self {
                request_rate: 0.0,
                latency_ms: LatencyPercentiles {
                    p50: 0.0,
                    p95: 0.0,
                    p99: 0.0,
                },
                rate_5xx: 0.0,
                in_flight_requests: 0,
                count_429: 0,
            };
        }
        Self {
            request_rate: round(view.requests as f64 / window.seconds(), 3),
            latency_ms: LatencyPercentiles::from_buckets(&view.buckets),
            rate_5xx: round(ratio(view.count_5xx, view.requests), 4),
            in_flight_requests: view.in_flight,
            count_429: view.count_429,
        }
    }
}

#[derive(Serialize)]
pub(super) struct LatencyPercentiles {
    p50: f64,
    p95: f64,
    p99: f64,
}

impl LatencyPercentiles {
    pub(super) fn from_buckets(buckets: &Buckets) -> Self {
        Self {
            p50: millis(buckets.quantile(0.50)),
            p95: millis(buckets.quantile(0.95)),
            p99: millis(buckets.quantile(0.99)),
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::{TimeZone, Utc};

    use super::{OverviewInput, OverviewResponse};
    use crate::features::monitoring::{HistoryWindow, Monitoring};

    #[test]
    fn overview_serializes_database_unavailable_alert_from_readiness() {
        let monitoring = Monitoring::new();
        let now = Utc
            .with_ymd_and_hms(2026, 1, 1, 0, 0, 0)
            .single()
            .expect("valid timestamp");
        let snapshot = monitoring.snapshot();
        let view = monitoring.window(HistoryWindow::FiveMinutes, now);
        let resources = monitoring.resources();
        let response = OverviewResponse::new(OverviewInput {
            now,
            window: HistoryWindow::FiveMinutes,
            database_ready: false,
            uptime_seconds: 1.0,
            snapshot: &snapshot,
            view: &view,
            resources,
            monitoring: &monitoring,
        });
        let body = serde_json::to_value(response).expect("overview serializes");
        assert_eq!(body["service"]["status"], "degraded");
        assert!(
            body["alerts"]
                .as_array()
                .expect("alerts array")
                .iter()
                .any(|alert| {
                    alert["code"] == "database_unavailable"
                        && alert["severity"] == "critical"
                        && alert["task"].is_null()
                }),
            "expected database_unavailable critical alert: {}",
            body["alerts"]
        );
    }
}
