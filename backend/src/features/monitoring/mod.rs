mod exposition;
mod http;
mod metrics;
mod overview;
mod resources;
mod snapshot;

use std::{net::SocketAddr, sync::Arc};

use sqlx::PgPool;
use tokio::net::TcpListener;

pub use exposition::router as metrics_router;
pub use http::record_request;
pub use overview::router as routes;
pub use resources::ProcessSample;

use resources::{ProcessSampler, ProcessSource, ResourcesSnapshot};

#[derive(Clone)]
pub struct Monitoring {
    inner: Arc<metrics::Metrics>,
}

impl Monitoring {
    pub fn new() -> Self {
        Self::build(None, ProcessSource::Live(ProcessSampler::new()))
    }

    pub fn with_pool(pool: PgPool) -> Self {
        Self::build(Some(pool), ProcessSource::Live(ProcessSampler::new()))
    }

    pub fn with_process_sample(pool: PgPool, sample: ProcessSample) -> Self {
        Self::build(Some(pool), ProcessSource::Fixed(sample))
    }

    fn build(pool: Option<PgPool>, process: ProcessSource) -> Self {
        Self {
            inner: Arc::new(
                metrics::Metrics::new(pool, process)
                    .expect("application metrics registration should succeed"),
            ),
        }
    }

    pub fn render(&self) -> Result<Vec<u8>, prometheus::Error> {
        self.inner.render()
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
}

impl Default for Monitoring {
    fn default() -> Self {
        Self::new()
    }
}

pub async fn bind_metrics_listener(addr: SocketAddr) -> std::io::Result<TcpListener> {
    TcpListener::bind(addr).await.map_err(|error| {
        std::io::Error::new(
            error.kind(),
            format!("METRICS_BIND_ADDR {addr} failed to bind: {error}"),
        )
    })
}
