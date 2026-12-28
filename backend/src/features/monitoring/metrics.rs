use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use prometheus::{
    CounterVec, Encoder, Gauge, GaugeVec, HistogramVec, IntGaugeVec, Registry, TextEncoder,
    register_counter_vec_with_registry, register_gauge_with_registry,
    register_histogram_vec_with_registry, register_int_gauge_vec_with_registry,
};
use sqlx::PgPool;

use super::auth_metrics::AuthMetrics;
use super::database_metrics::{
    DatabaseMetrics, DatabaseOperationSnapshot, database_operations as snapshot_database_operations,
};
use super::resources::{
    PoolSample, ProcessSource, ResourcesSnapshot, register_optional_gauge, set_optional_gauge,
};
use super::session_cleanup_metrics::SessionCleanupMetrics;
use super::snapshot::{HttpRaw, HttpSnapshot, http_raw, http_snapshot};
use super::telemetry::{AuthEvent, BackgroundTaskSnapshot, DatabaseOperation};

pub(super) struct Metrics {
    registry: Registry,
    uptime_seconds: Gauge,
    started_at: Instant,
    http_requests_total: CounterVec,
    http_request_duration_seconds: HistogramVec,
    http_requests_in_flight: IntGaugeVec,
    process_cpu_usage_ratio: Option<GaugeVec>,
    process_resident_memory_bytes: Option<GaugeVec>,
    process_threads: Option<GaugeVec>,
    process_open_fds: Option<GaugeVec>,
    database_pool_connections: IntGaugeVec,
    database_operations: DatabaseMetrics,
    auth: AuthMetrics,
    session_cleanup: SessionCleanupMetrics,
    pool: Option<PgPool>,
    process: ProcessSource,
}

impl Metrics {
    pub(super) fn new(
        pool: Option<PgPool>,
        process: ProcessSource,
    ) -> Result<Self, prometheus::Error> {
        let registry = Registry::new();
        let uptime_seconds = register_gauge_with_registry!(
            "app_uptime_seconds",
            "Application uptime in seconds.",
            registry
        )?;
        let build_info = register_int_gauge_vec_with_registry!(
            "app_build_info",
            "Application build information.",
            &["version"],
            registry
        )?;
        build_info
            .with_label_values(&[env!("CARGO_PKG_VERSION")])
            .set(1);

        let http_requests_total = register_counter_vec_with_registry!(
            "http_requests_total",
            "Total number of HTTP requests.",
            &["method", "route", "status"],
            registry
        )?;
        let http_request_duration_seconds = register_histogram_vec_with_registry!(
            "http_request_duration_seconds",
            "HTTP request duration in seconds.",
            &["method", "route", "status"],
            registry
        )?;
        let http_requests_in_flight = register_int_gauge_vec_with_registry!(
            "http_requests_in_flight",
            "Current number of in-flight HTTP requests.",
            &["method", "route"],
            registry
        )?;
        let process_cpu_usage_ratio = register_optional_gauge(
            "process_cpu_usage_ratio",
            "Process CPU usage as a ratio of one core.",
            &registry,
        )?;
        let process_resident_memory_bytes = register_optional_gauge(
            "process_resident_memory_bytes",
            "Process resident memory in bytes.",
            &registry,
        )?;
        let process_threads =
            register_optional_gauge("process_threads", "Number of process threads.", &registry)?;
        let process_open_fds = register_optional_gauge(
            "process_open_fds",
            "Number of open file descriptors.",
            &registry,
        )?;
        let database_pool_connections = register_int_gauge_vec_with_registry!(
            "database_pool_connections",
            "Current database pool connections by state.",
            &["state"],
            registry
        )?;
        let database_operations = DatabaseMetrics::new(&registry)?;
        let auth = AuthMetrics::new(&registry)?;
        let session_cleanup = SessionCleanupMetrics::new(&registry)?;

        let started_at = Instant::now();
        uptime_seconds.set(0.0);

        Ok(Self {
            registry,
            uptime_seconds,
            started_at,
            http_requests_total,
            http_request_duration_seconds,
            http_requests_in_flight,
            process_cpu_usage_ratio,
            process_resident_memory_bytes,
            process_threads,
            process_open_fds,
            database_pool_connections,
            database_operations,
            auth,
            session_cleanup,
            pool,
            process,
        })
    }

    pub(super) fn adjust_http_in_flight(&self, method: &str, route: &str, delta: i64) {
        self.http_requests_in_flight
            .with_label_values(&[method, route])
            .add(delta);
    }

    pub(super) fn observe_http_request(
        &self,
        method: &str,
        route: &str,
        status: &str,
        duration: Duration,
    ) {
        let labels = [method, route, status];
        self.http_requests_total.with_label_values(&labels).inc();
        self.http_request_duration_seconds
            .with_label_values(&labels)
            .observe(duration.as_secs_f64());
    }

    pub(super) fn observe_database_operation(
        &self,
        operation: DatabaseOperation,
        duration: Duration,
        error: bool,
    ) {
        self.database_operations.observe(operation, duration, error);
    }

    pub(super) fn database_operations(&self) -> Vec<DatabaseOperationSnapshot> {
        snapshot_database_operations(&self.registry)
    }

    pub(super) fn record_auth_event(&self, event: AuthEvent) {
        self.auth.record(event);
    }

    pub(super) fn auth_count(&self, event: AuthEvent) -> u64 {
        self.auth.count(event)
    }

    pub(super) fn record_session_cleanup_success(&self, at: DateTime<Utc>, duration: Duration) {
        self.session_cleanup.record_success(at, duration);
    }

    pub(super) fn record_session_cleanup_failure(&self, duration: Duration) {
        self.session_cleanup.record_failure(duration);
    }

    pub(super) fn background_tasks(&self) -> Vec<BackgroundTaskSnapshot> {
        vec![self.session_cleanup.snapshot()]
    }

    pub(super) fn render(&self) -> Result<Vec<u8>, prometheus::Error> {
        self.uptime_seconds
            .set(self.started_at.elapsed().as_secs_f64());
        self.resources();
        let families = self.registry.gather();
        let mut buffer = Vec::new();
        TextEncoder::new().encode(&families, &mut buffer)?;
        Ok(buffer)
    }

    pub(super) fn uptime_seconds(&self) -> f64 {
        self.started_at.elapsed().as_secs_f64()
    }

    pub(super) fn snapshot(&self) -> HttpSnapshot {
        http_snapshot(&self.registry)
    }

    pub(super) fn http_raw(&self) -> HttpRaw {
        http_raw(&self.registry)
    }

    pub(super) fn pool_sample(&self) -> Option<PoolSample> {
        self.pool.as_ref().map(PoolSample::from_pool)
    }

    pub(super) fn resources(&self) -> ResourcesSnapshot {
        let process = self.process.sample();
        set_optional_gauge(&self.process_cpu_usage_ratio, process.cpu_ratio);
        set_optional_gauge(
            &self.process_resident_memory_bytes,
            process.resident_memory_bytes.map(|value| value as f64),
        );
        set_optional_gauge(
            &self.process_threads,
            process.threads.map(|value| value as f64),
        );
        set_optional_gauge(
            &self.process_open_fds,
            process.open_fds.map(|value| value as f64),
        );
        let pool = self.pool.as_ref().map(PoolSample::from_pool);
        if let Some(pool) = pool {
            for (state, value) in [
                ("size", pool.size),
                ("idle", pool.idle),
                ("active", pool.active),
                ("max", pool.max),
            ] {
                self.database_pool_connections
                    .with_label_values(&[state])
                    .set(value as i64);
            }
        }
        ResourcesSnapshot { process, pool }
    }
}
