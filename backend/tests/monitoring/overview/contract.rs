use std::time::Duration;

use app_backend::config::ThrottleConfig;
use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

use super::{builtin_role_id, register, register_admin, replace_roles};
use crate::common;

#[sqlx::test]
async fn overview_returns_live_snapshot_endpoint_breakdown_and_no_store_header(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "overview-contract@example.com").await;

    let me = common::send(&app, common::me_request(Some(&admin.cookie))).await;
    assert_eq!(me.status, StatusCode::OK);

    let missing_role = Uuid::new_v4();
    let deleted = common::send(
        &app,
        common::management_api::delete_role_request(Some(&admin.cookie), &missing_role.to_string()),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NOT_FOUND);

    let response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(
        response
            .headers
            .get("cache-control")
            .and_then(|value| value.to_str().ok()),
        Some("no-store")
    );

    let body = response.json();
    let collected_at = body["collected_at"].as_str().expect("collected_at");
    chrono::DateTime::parse_from_rfc3339(collected_at).expect("RFC 3339 timestamp");

    assert_eq!(body["service"]["status"], "ok");
    assert_eq!(body["service"]["version"], env!("CARGO_PKG_VERSION"));
    assert_eq!(body["service"]["database_ready"], true);
    assert!(
        body["service"]["uptime_seconds"]
            .as_f64()
            .is_some_and(|uptime| uptime >= 0.0)
    );

    let http = &body["http"];
    assert!(http["request_rate"].as_f64().is_some_and(|rate| rate > 0.0));
    for field in ["p50", "p95", "p99"] {
        assert!(
            http["latency_ms"][field]
                .as_f64()
                .is_some_and(|value| value >= 0.0),
            "latency_ms.{field}"
        );
    }
    assert_eq!(http["rate_5xx"], 0.0);
    assert_eq!(http["in_flight_requests"], 0);
    assert_eq!(http["count_429"], 0);

    let endpoints = body["endpoints"].as_array().expect("endpoints array");
    let me_endpoint = endpoints
        .iter()
        .find(|endpoint| endpoint["method"] == "GET" && endpoint["route"] == "/api/auth/me")
        .expect("GET /api/auth/me endpoint");
    assert!(
        me_endpoint["requests"]
            .as_u64()
            .is_some_and(|count| count >= 1)
    );
    assert_eq!(me_endpoint["rate_5xx"], 0.0);
    assert_eq!(me_endpoint["count_429"], 0);
    assert!(
        me_endpoint["p95_latency_ms"]
            .as_f64()
            .is_some_and(|value| value >= 0.0)
    );

    let delete_endpoint = endpoints
        .iter()
        .find(|endpoint| endpoint["method"] == "DELETE" && endpoint["route"] == "/api/roles/{id}")
        .expect("template route for DELETE role");
    assert!(
        delete_endpoint["requests"]
            .as_u64()
            .is_some_and(|count| count >= 1)
    );
    assert!(
        !endpoints.iter().any(|endpoint| {
            endpoint["route"]
                .as_str()
                .is_some_and(|route| route.contains("/api/monitoring"))
        }),
        "overview request leaked into endpoints: {endpoints:?}"
    );
    assert!(
        !response.text().contains(&missing_role.to_string()),
        "raw path id leaked into overview"
    );
}

#[sqlx::test]
async fn overview_reports_rate_limited_requests(pool: PgPool) {
    let throttle = ThrottleConfig {
        auth_ip_max_requests: 1,
        auth_ip_window: Duration::from_secs(60),
        login_max_failures: 5,
        login_lockout: Duration::from_secs(900),
    };
    let app = common::setup_with_throttle(pool.clone(), throttle).await;
    let admin = register(&app, "overview-throttle-admin@example.com").await;
    let admin_role = builtin_role_id(&pool, "admin").await;
    replace_roles(&pool, admin.id, &[admin_role]).await;
    let admin_cookie = common::admin_login_cookie_from(
        &app,
        common::ip(9),
        "overview-throttle-admin@example.com",
        common::VALID_PASSWORD,
    )
    .await;

    let limited = common::send(
        &app,
        common::login_request("nobody@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(response.status, StatusCode::OK);
    let body = response.json();
    assert_eq!(body["http"]["count_429"], 1);
    assert_eq!(body["http"]["rate_5xx"], 0.0);
    let endpoint = body["endpoints"]
        .as_array()
        .expect("endpoints")
        .iter()
        .find(|endpoint| endpoint["method"] == "POST" && endpoint["route"] == "/api/auth/login")
        .expect("POST /api/auth/login endpoint");
    assert_eq!(endpoint["requests"], 1);
    assert_eq!(endpoint["count_429"], 1);
    assert_eq!(endpoint["rate_5xx"], 0.0);
    assert!(
        endpoint["p95_latency_ms"]
            .as_f64()
            .is_some_and(|value| value >= 0.0)
    );
}
