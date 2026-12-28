use chrono::SecondsFormat;
use serde::Serialize;

use super::super::{
    database_metrics::DatabaseOperationSnapshot,
    history::{Sample, ratio},
    resources::{PoolSample, ProcessSample},
    round,
    snapshot::EndpointSnapshot,
};
use super::millis;
use super::response::LatencyPercentiles;

#[derive(Serialize)]
pub(super) struct SeriesPoint {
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
    pub(super) fn from_sample(sample: &Sample) -> Self {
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
pub(super) struct ProcessTelemetry {
    cpu_percent: Option<f64>,
    resident_memory_bytes: Option<u64>,
    threads: Option<u64>,
    open_fds: Option<u64>,
}

impl ProcessTelemetry {
    pub(super) fn from_sample(sample: ProcessSample) -> Self {
        Self {
            cpu_percent: sample.cpu_ratio.map(|ratio| round(ratio * 100.0, 3)),
            resident_memory_bytes: sample.resident_memory_bytes,
            threads: sample.threads,
            open_fds: sample.open_fds,
        }
    }
}

#[derive(Serialize)]
pub(super) struct DatabaseTelemetry {
    pub(super) pool: Option<PoolTelemetry>,
    pub(super) operations: Vec<DatabaseOperationTelemetry>,
}

#[derive(Serialize)]
pub(super) struct PoolTelemetry {
    size: u64,
    idle: u64,
    active: u64,
    max: u64,
}

impl PoolTelemetry {
    pub(super) fn from_sample(sample: PoolSample) -> Self {
        Self {
            size: sample.size,
            idle: sample.idle,
            active: sample.active,
            max: sample.max,
        }
    }
}

#[derive(Serialize)]
pub(super) struct DatabaseOperationTelemetry {
    operation: &'static str,
    requests: u64,
    latency_ms: LatencyPercentiles,
    errors: u64,
}

impl DatabaseOperationTelemetry {
    pub(super) fn from_snapshot(snapshot: &DatabaseOperationSnapshot) -> Self {
        Self {
            operation: snapshot.operation.as_str(),
            requests: snapshot.requests,
            latency_ms: LatencyPercentiles::from_buckets(&snapshot.buckets),
            errors: snapshot.errors,
        }
    }
}

#[derive(Serialize)]
pub(super) struct EndpointPerformance {
    method: String,
    route: String,
    requests: u64,
    p95_latency_ms: f64,
    rate_5xx: f64,
    count_429: u64,
}

impl EndpointPerformance {
    pub(super) fn from_snapshot(endpoint: &EndpointSnapshot) -> Self {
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
