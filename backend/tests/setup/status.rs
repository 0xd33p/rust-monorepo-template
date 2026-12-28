use std::time::Duration;

use axum::http::StatusCode;
use notes_backend::config::ThrottleConfig;
use serde_json::json;
use sqlx::PgPool;

use crate::common;

#[sqlx::test]
async fn status_is_public_no_store_and_reports_pending(pool: PgPool) {
    let app = common::setup(pool).await;

    let response = common::send(&app, common::setup_api::status_request()).await;

    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.json(), json!({ "required": true }));
    assert_eq!(
        response
            .headers
            .get("cache-control")
            .and_then(|value| value.to_str().ok()),
        Some("no-store")
    );
}

#[sqlx::test]
async fn status_is_rate_limited_per_ip(pool: PgPool) {
    let throttle = ThrottleConfig {
        auth_ip_max_requests: 1,
        auth_ip_window: Duration::from_secs(60),
        ..ThrottleConfig::default()
    };
    let app = common::setup_with_throttle(pool, throttle).await;

    let first = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(first.status, StatusCode::OK);

    let second = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(second.json()["error"]["code"], "rate_limited");
}
