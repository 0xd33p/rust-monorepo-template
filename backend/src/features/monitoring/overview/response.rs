use chrono::SecondsFormat;
use serde::Serialize;

use super::super::{
    HistoryWindow,
    buckets::Buckets,
    history::{Sample, WindowView, ratio},
    resources::{PoolSample, ProcessSample, ResourcesSnapshot},
    snapshot::{EndpointSnapshot, HttpSnapshot},
};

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
}

impl OverviewResponse {
    pub(super) fn new(
        collected_at: String,
        window: HistoryWindow,
        database_ready: bool,
        uptime_seconds: f64,
        snapshot: &HttpSnapshot,
        view: &WindowView,
        resources: ResourcesSnapshot,
    ) -> Self {
        Self {
            collected_at,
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
            },
            endpoints: snapshot
                .endpoints
                .iter()
                .map(EndpointPerformance::from_snapshot)
                .collect(),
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
struct LatencyPercentiles {
    p50: f64,
    p95: f64,
    p99: f64,
}

impl LatencyPercentiles {
    fn from_buckets(buckets: &Buckets) -> Self {
        Self {
            p50: millis(buckets.quantile(0.50)),
            p95: millis(buckets.quantile(0.95)),
            p99: millis(buckets.quantile(0.99)),
        }
    }
}

#[derive(Serialize)]
struct SeriesPoint {
    timestamp: String,
    request_rate: f64,
    latency_ms: LatencyPercentiles,
    rate_5xx: f64,
    in_flight_requests: u64,
    count_429: u64,
    cpu_percent: Option<f64>,
    resident_memory_bytes: Option<u64>,
    pool_utilization: Option<f64>,
}

impl SeriesPoint {
    fn from_sample(sample: &Sample) -> Self {
        Self {
            timestamp: sample
                .timestamp
                .to_rfc3339_opts(SecondsFormat::Millis, true),
            request_rate: round(sample.request_rate(), 3),
            latency_ms: LatencyPercentiles::from_buckets(&sample.buckets),
            rate_5xx: round(sample.rate_5xx(), 4),
            in_flight_requests: sample.in_flight,
            count_429: sample.count_429,
            cpu_percent: sample
                .process
                .cpu_ratio
                .map(|ratio| round(ratio * 100.0, 3)),
            resident_memory_bytes: sample.process.resident_memory_bytes,
            pool_utilization: sample
                .pool_utilization()
                .map(|utilization| round(utilization, 4)),
        }
    }
}

#[derive(Serialize)]
struct ProcessTelemetry {
    cpu_percent: Option<f64>,
    resident_memory_bytes: Option<u64>,
    threads: Option<u64>,
    open_fds: Option<u64>,
}

impl ProcessTelemetry {
    fn from_sample(sample: ProcessSample) -> Self {
        Self {
            cpu_percent: sample.cpu_ratio.map(|ratio| round(ratio * 100.0, 3)),
            resident_memory_bytes: sample.resident_memory_bytes,
            threads: sample.threads,
            open_fds: sample.open_fds,
        }
    }
}

#[derive(Serialize)]
struct DatabaseTelemetry {
    pool: Option<PoolTelemetry>,
}

#[derive(Serialize)]
struct PoolTelemetry {
    size: u64,
    idle: u64,
    active: u64,
    max: u64,
}

impl PoolTelemetry {
    fn from_sample(sample: PoolSample) -> Self {
        Self {
            size: sample.size,
            idle: sample.idle,
            active: sample.active,
            max: sample.max,
        }
    }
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

impl EndpointPerformance {
    fn from_snapshot(endpoint: &EndpointSnapshot) -> Self {
        Self {
            method: endpoint.method.clone(),
            route: endpoint.route.clone(),
            requests: endpoint.requests,
            p95_latency_ms: millis(endpoint.p95_seconds),
            rate_5xx: ratio(endpoint.count_5xx, endpoint.requests),
            count_429: endpoint.count_429,
        }
    }
}

fn millis(seconds: f64) -> f64 {
    round(seconds * 1000.0, 3)
}

fn round(value: f64, decimals: i32) -> f64 {
    let factor = 10_f64.powi(decimals);
    (value * factor).round() / factor
}
