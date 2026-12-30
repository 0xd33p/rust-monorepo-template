use app_backend::features::monitoring::{Monitoring, metrics_router};
use axum::http::StatusCode;

use crate::common;

#[tokio::test]
async fn metrics_endpoint_serves_prometheus_text_without_session_authentication() {
    let monitoring = Monitoring::new();
    let app = metrics_router(monitoring);

    let response = common::send(&app, common::get("/metrics")).await;

    assert_eq!(response.status, StatusCode::OK);
    let content_type = response
        .headers
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .expect("content type");
    assert_eq!(
        content_type, "text/plain; version=0.0.4; charset=utf-8",
        "content-type was {content_type}"
    );

    let body = response.text();
    assert!(
        body.contains("app_build_info{version=\"0.1.0\"} 1"),
        "body was:\n{body}"
    );
    assert!(body.contains("app_uptime_seconds "), "body was:\n{body}");

    for (name, expected) in [
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        ("x-frame-options", "DENY"),
        (
            "content-security-policy",
            "default-src 'none'; frame-ancestors 'none'",
        ),
    ] {
        let values: Vec<&str> = response
            .headers
            .get_all(name)
            .iter()
            .map(|value| value.to_str().expect("header value"))
            .collect();
        assert_eq!(values, vec![expected], "header {name}");
    }
    assert!(response.headers.get("strict-transport-security").is_none());
}

#[tokio::test]
async fn metrics_endpoint_only_serves_the_metrics_path() {
    let app = metrics_router(Monitoring::new());

    let response = common::send(&app, common::get("/other")).await;

    assert_eq!(response.status, StatusCode::NOT_FOUND);
}
