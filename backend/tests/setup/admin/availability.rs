use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::common;

use crate::common::database::setup_row;
use common::setup_api::admin_request;

#[sqlx::test]
async fn malformed_json_and_csrf_failures_are_rejected_before_setup(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let malformed = common::send(&app, common::setup_api::admin_body_request("{\"email\":")).await;
    assert_eq!(malformed.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed.json()["error"]["code"], "bad_request");

    let request = axum::http::Request::builder()
        .method("POST")
        .uri("/api/setup/admin")
        .header("content-type", "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("sec-fetch-site", "same-origin")
        .body(axum::body::Body::from(
            json!({
                "email": "admin@example.com",
                "password": common::VALID_PASSWORD
            })
            .to_string(),
        ))
        .expect("valid request");
    let missing_csrf = common::send(&app, request).await;
    assert_eq!(missing_csrf.status, StatusCode::FORBIDDEN);
    assert_eq!(missing_csrf.json()["error"]["code"], "csrf_failed");

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn setup_admin_does_not_require_a_token(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let response = common::send(
        &app,
        admin_request("admin@example.com", common::VALID_PASSWORD),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    assert_eq!(response.json()["email"], "admin@example.com");
}

#[sqlx::test]
async fn setup_admin_is_rate_limited_per_ip(pool: PgPool) {
    let throttle = notes_backend::config::ThrottleConfig {
        auth_ip_max_requests: 1,
        auth_ip_window: std::time::Duration::from_secs(60),
        ..notes_backend::config::ThrottleConfig::default()
    };
    let app = common::setup_with_throttle(pool.clone(), throttle).await;

    let first = common::send(
        &app,
        common::setup_api::admin_request_from(
            common::ip(9),
            "not-an-email",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(first.status, StatusCode::UNPROCESSABLE_ENTITY);

    let second = common::send(
        &app,
        common::setup_api::admin_request_from(
            common::ip(9),
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(second.json()["error"]["code"], "rate_limited");
    assert_eq!(setup_row(&pool).await, (None, None));
}
