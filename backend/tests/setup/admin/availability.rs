use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::common;

use crate::common::database::setup_row;
use common::setup_api::{SETUP_TOKEN, admin_request, admin_request_without_token};

#[sqlx::test]
async fn setup_admin_is_unavailable_when_token_is_not_configured(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), None).await;

    let response = common::send(
        &app,
        admin_request(
            "anything-long-enough",
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;

    assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(response.json()["error"]["code"], "setup_unavailable");
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn malformed_json_and_csrf_failures_are_rejected_before_setup(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;

    let malformed = common::send(&app, common::setup_api::admin_body_request("{\"token\":")).await;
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
                "token": SETUP_TOKEN,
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
async fn wrong_or_missing_token_is_rejected_without_creating_a_user(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;
    let wrong_token = "wrong-setup-token-0123456789";

    for request in [
        admin_request(wrong_token, "wrong@example.com", common::VALID_PASSWORD),
        admin_request("", "empty@example.com", common::VALID_PASSWORD),
        admin_request_without_token("missing@example.com", common::VALID_PASSWORD),
    ] {
        let response = common::send(&app, request).await;
        assert_eq!(response.status, StatusCode::FORBIDDEN);
        let body = response.json();
        assert_eq!(body["error"]["code"], "invalid_setup_token");
        assert!(!response.text().contains(wrong_token));
        assert!(!response.text().contains(SETUP_TOKEN));
    }

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn setup_admin_is_rate_limited_per_ip(pool: PgPool) {
    let throttle = notes_backend::config::ThrottleConfig {
        auth_ip_max_requests: 1,
        auth_ip_window: std::time::Duration::from_secs(60),
        ..notes_backend::config::ThrottleConfig::default()
    };
    let app =
        common::setup_with_setup_token_and_throttle(pool.clone(), Some(SETUP_TOKEN), throttle)
            .await;

    let first = common::send(
        &app,
        common::setup_api::admin_request_from(
            common::ip(9),
            "wrong-token-0123456789",
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(first.status, StatusCode::FORBIDDEN);

    let second = common::send(
        &app,
        common::setup_api::admin_request_from(
            common::ip(9),
            SETUP_TOKEN,
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(second.json()["error"]["code"], "rate_limited");
    assert_eq!(setup_row(&pool).await, (None, None));
}
