mod auth_metrics;
mod buckets;
mod exposition;
mod history;
mod http;
mod metrics;
mod overview;
mod resources;
mod session_cleanup_metrics;
mod snapshot;
mod telemetry;

use std::{
    net::SocketAddr,
    sync::{Arc, Mutex},
    time::Duration,
};

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use tokio::net::TcpListener;

pub use exposition::router as metrics_router;
pub use history::{Clock, HistoryConfig, HistoryWindow, ManualClock, SystemClock};
pub use http::record_request;
pub use overview::router as routes;
pub use resources::ProcessSample;
pub use telemetry::{
    AuthEvent, BackgroundTaskSnapshot, BackgroundTaskStatus, SESSION_CLEANUP_TASK,
};

use history::History;
use resources::{ProcessSampler, ProcessSource, ResourcesSnapshot};

#[derive(Clone)]
pub struct Monitoring {
    inner: Arc<metrics::Metrics>,
    history_process: Arc<ProcessSource>,
    history: Arc<Mutex<History>>,
    config: HistoryConfig,
}

impl Monitoring {
    pub fn new() -> Self {
        Self::build(
            None,
            ProcessSource::Live(ProcessSampler::new()),
            ProcessSource::Live(ProcessSampler::new()),
            HistoryConfig::default(),
        )
    }

    pub fn with_pool(pool: PgPool) -> Self {
        Self::build(
            Some(pool),
            ProcessSource::Live(ProcessSampler::new()),
            ProcessSource::Live(ProcessSampler::new()),
            HistoryConfig::default(),
        )
    }

    pub fn with_history(pool: PgPool, config: HistoryConfig) -> Self {
        Self::build(
            Some(pool),
            ProcessSource::Live(ProcessSampler::new()),
            ProcessSource::Live(ProcessSampler::new()),
            config,
        )
    }

    pub fn with_process_sample(pool: PgPool, sample: ProcessSample) -> Self {
        Self::build(
            Some(pool),
            ProcessSource::Fixed(sample),
            ProcessSource::Fixed(sample),
            HistoryConfig::default(),
        )
    }

    pub fn with_history_and_process_sample(
        pool: PgPool,
        config: HistoryConfig,
        sample: ProcessSample,
    ) -> Self {
        Self::build(
            Some(pool),
            ProcessSource::Fixed(sample),
            ProcessSource::Fixed(sample),
            config,
        )
    }

    fn build(
        pool: Option<PgPool>,
        process: ProcessSource,
        history_process: ProcessSource,
        config: HistoryConfig,
    ) -> Self {
        let history = History::new(config.capacity);
        Self {
            inner: Arc::new(
                metrics::Metrics::new(pool, process)
                    .expect("application metrics registration should succeed"),
            ),
            history_process: Arc::new(history_process),
            history: Arc::new(Mutex::new(history)),
            config,
        }
    }

    pub fn render(&self) -> Result<Vec<u8>, prometheus::Error> {
        self.inner.render()
    }

    pub fn record_auth_event(&self, event: AuthEvent) {
        self.inner.record_auth_event(event);
    }

    pub fn auth_count(&self, event: AuthEvent) -> u64 {
        self.inner.auth_count(event)
    }

    pub fn record_session_cleanup_success(&self, duration: Duration) {
        let at = self.now();
        self.inner.record_session_cleanup_success(at, duration);
    }

    pub fn record_session_cleanup_failure(&self, duration: Duration) {
        self.inner.record_session_cleanup_failure(duration);
    }

    pub fn background_tasks(&self) -> Vec<BackgroundTaskSnapshot> {
        self.inner.background_tasks()
    }

    pub fn sample_interval(&self) -> Duration {
        self.config.interval
    }

    pub fn record_sample(&self) {
        let raw = self.inner.http_raw();
        let process = self.history_process.sample();
        let pool = self.inner.pool_sample();
        let uptime_seconds = self.inner.uptime_seconds();
        let now = self.config.clock.now();
        self.history
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .record(raw, process, pool, uptime_seconds, now);
    }

    fn uptime_seconds(&self) -> f64 {
        self.inner.uptime_seconds()
    }

    fn snapshot(&self) -> snapshot::HttpSnapshot {
        self.inner.snapshot()
    }

    fn resources(&self) -> ResourcesSnapshot {
        self.inner.resources()
    }

    fn now(&self) -> DateTime<Utc> {
        self.config.clock.now()
    }

    fn window(&self, window: HistoryWindow, now: DateTime<Utc>) -> history::WindowView {
        self.history
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .window(window, now)
    }
}

impl Default for Monitoring {
    fn default() -> Self {
        Self::new()
    }
}

pub(super) fn round(value: f64, decimals: i32) -> f64 {
    let factor = 10_f64.powi(decimals);
    (value * factor).round() / factor
}

pub async fn bind_metrics_listener(addr: SocketAddr) -> std::io::Result<TcpListener> {
    TcpListener::bind(addr).await.map_err(|error| {
        std::io::Error::new(
            error.kind(),
            format!("METRICS_BIND_ADDR {addr} failed to bind: {error}"),
        )
    })
}
