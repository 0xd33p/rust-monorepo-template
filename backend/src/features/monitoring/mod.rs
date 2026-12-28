mod exposition;
mod http;
mod metrics;
mod overview;
mod snapshot;

use std::{net::SocketAddr, sync::Arc};

use tokio::net::TcpListener;

pub use exposition::router as metrics_router;
pub use http::record_request;
pub use overview::router as routes;

#[derive(Clone)]
pub struct Monitoring {
    inner: Arc<metrics::Metrics>,
}

impl Monitoring {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(
                metrics::Metrics::new().expect("application metrics registration should succeed"),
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
