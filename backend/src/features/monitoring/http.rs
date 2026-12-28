use std::time::Instant;

use axum::{
    extract::{MatchedPath, Request, State},
    http::Method,
    middleware::Next,
    response::Response,
};

use super::Monitoring;

pub const UNMATCHED_ROUTE: &str = "unmatched";

const EXCLUDED_ROUTES: [&str; 3] = ["/api/health", "/api/ready", "/metrics"];
const MONITORING_PREFIX: &str = "/api/monitoring";

pub async fn record_request(
    State(monitoring): State<Monitoring>,
    request: Request,
    next: Next,
) -> Response {
    let method = method_label(request.method());
    let route = request.extensions().get::<MatchedPath>().map_or_else(
        || UNMATCHED_ROUTE.to_owned(),
        |path| path.as_str().to_owned(),
    );
    if is_excluded(&route, request.uri().path()) {
        return next.run(request).await;
    }

    monitoring.inner.adjust_http_in_flight(method, &route, 1);
    let guard = HttpRequestGuard {
        monitoring,
        method,
        route,
        started: Instant::now(),
    };
    let response = next.run(request).await;
    guard.finish(response.status().as_u16());
    response
}

pub(super) fn is_excluded(route: &str, path: &str) -> bool {
    EXCLUDED_ROUTES.contains(&route)
        || is_monitoring_path(route)
        || is_monitoring_path(path)
        || path == "/metrics"
}

fn is_monitoring_path(path: &str) -> bool {
    path.strip_prefix(MONITORING_PREFIX)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

fn method_label(method: &Method) -> &'static str {
    match method.as_str() {
        "GET" => "GET",
        "POST" => "POST",
        "PUT" => "PUT",
        "PATCH" => "PATCH",
        "DELETE" => "DELETE",
        "HEAD" => "HEAD",
        "OPTIONS" => "OPTIONS",
        "TRACE" => "TRACE",
        "CONNECT" => "CONNECT",
        _ => "OTHER",
    }
}

struct HttpRequestGuard {
    monitoring: Monitoring,
    method: &'static str,
    route: String,
    started: Instant,
}

impl HttpRequestGuard {
    fn finish(self, status: u16) {
        self.monitoring.inner.observe_http_request(
            self.method,
            &self.route,
            &status.to_string(),
            self.started.elapsed(),
        );
    }
}

impl Drop for HttpRequestGuard {
    fn drop(&mut self) {
        self.monitoring
            .inner
            .adjust_http_in_flight(self.method, &self.route, -1);
    }
}
