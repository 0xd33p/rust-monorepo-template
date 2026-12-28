use std::time::{Duration, Instant};

use prometheus::{
    CounterVec, Encoder, Gauge, HistogramVec, IntGaugeVec, Registry, TextEncoder,
    register_counter_vec_with_registry, register_gauge_with_registry,
    register_histogram_vec_with_registry, register_int_gauge_vec_with_registry,
};

use super::snapshot::{HttpSnapshot, http_snapshot};

pub(super) struct Metrics {
    registry: Registry,
    uptime_seconds: Gauge,
    started_at: Instant,
    http_requests_total: CounterVec,
    http_request_duration_seconds: HistogramVec,
    http_requests_in_flight: IntGaugeVec,
}

impl Metrics {
    pub(super) fn new() -> Result<Self, prometheus::Error> {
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

        let started_at = Instant::now();
        uptime_seconds.set(0.0);

        Ok(Self {
            registry,
            uptime_seconds,
            started_at,
            http_requests_total,
            http_request_duration_seconds,
            http_requests_in_flight,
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

    pub(super) fn render(&self) -> Result<Vec<u8>, prometheus::Error> {
        self.uptime_seconds
            .set(self.started_at.elapsed().as_secs_f64());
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
}
