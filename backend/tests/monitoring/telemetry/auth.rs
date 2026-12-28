use std::time::Duration;

use axum::{
    body::Body,
    http::{
        Method, Request, StatusCode,
        header::{CONTENT_TYPE, ORIGIN},
    },
};
use notes_backend::config::ThrottleConfig;
use serde_json::json;
use sqlx::PgPool;

use super::{auth_count, register_admin, rendered_metrics};
use crate::common;

fn csrf_rejected_login_request(email: &str, password: &str) -> Request<Body> {
    Request::builder()
        .method(Method::POST)
        .uri("/api/auth/login")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, common::APP_ORIGIN)
        .header("sec-fetch-site", "same-origin")
        .body(Body::from(
            json!({ "email": email, "password": password }).to_string(),
        ))
        .expect("valid request")
}

#[sqlx::test]
async fn auth_counters_record_registration_sign_ins_failures_and_csrf_rejections(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;
    let admin_email = "telemetry-admin@example.com";
    let admin_cookie = register_admin(&app, &pool, admin_email).await;

    let email = "telemetry-user@example.com";
    let password = "Telemetry Password 2026!";
    let registered = common::send(&app, common::register_request(email, password)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();

    let logout = common::send(&app, common::logout_request(Some(&cookie))).await;
    assert_eq!(logout.status, StatusCode::NO_CONTENT);

    let success = common::send(&app, common::login_request(email, password)).await;
    assert_eq!(success.status, StatusCode::OK);

    let wrong_password =
        common::send(&app, common::login_request(email, "wrong password 123456")).await;
    assert_eq!(wrong_password.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        wrong_password.json()["error"]["code"],
        "invalid_credentials"
    );

    let unknown_email = common::send(
        &app,
        common::login_request("telemetry-unknown@example.com", password),
    )
    .await;
    assert_eq!(unknown_email.status, StatusCode::UNAUTHORIZED);

    let csrf_rejected = common::send(&app, csrf_rejected_login_request(email, password)).await;
    assert_eq!(csrf_rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(csrf_rejected.json()["error"]["code"], "csrf_failed");

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    assert_eq!(auth_count(&body, "registration"), 2);
    assert_eq!(auth_count(&body, "sign_in_success"), 2);
    assert_eq!(auth_count(&body, "sign_in_failure"), 2);
    assert_eq!(auth_count(&body, "sign_in_lockout"), 0);
    assert_eq!(auth_count(&body, "rate_limited"), 0);
    assert_eq!(auth_count(&body, "setup_completed"), 0);
    assert_eq!(auth_count(&body, "csrf_rejected"), 1);

    let metrics = rendered_metrics(&monitoring);
    for expected in [
        "auth_events_total{event=\"registration\"} 2",
        "auth_events_total{event=\"sign_in_success\"} 2",
        "auth_events_total{event=\"sign_in_failure\"} 2",
        "auth_events_total{event=\"sign_in_lockout\"} 0",
        "auth_events_total{event=\"rate_limited\"} 0",
        "auth_events_total{event=\"setup_completed\"} 0",
        "auth_events_total{event=\"csrf_rejected\"} 1",
    ] {
        assert!(
            metrics.contains(expected),
            "missing {expected:?} in:\n{metrics}"
        );
    }
    let overview_text = overview.text();
    for secret in [
        admin_email,
        admin_cookie.as_str(),
        email,
        password,
        cookie.as_str(),
        "telemetry-unknown@example.com",
    ] {
        assert!(
            !metrics.contains(secret),
            "sensitive value {secret:?} leaked into metrics:\n{metrics}"
        );
        assert!(
            !overview_text.contains(secret),
            "sensitive value {secret:?} leaked into overview:\n{overview_text}"
        );
    }
}

#[sqlx::test]
async fn auth_counters_record_user_lockout_separately_from_rate_limiting(pool: PgPool) {
    let throttle = ThrottleConfig {
        auth_ip_max_requests: 100,
        auth_ip_window: Duration::from_secs(60),
        login_max_failures: 1,
        login_lockout: Duration::from_secs(900),
    };
    let app = common::setup_with_throttle(pool.clone(), throttle).await;
    let admin_cookie = register_admin(&app, &pool, "lockout-admin@example.com").await;

    let email = "telemetry-lockout@example.com";
    let registered = common::send(
        &app,
        common::register_request(email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);

    let failure = common::send(&app, common::login_request(email, "wrong password 123456")).await;
    assert_eq!(failure.status, StatusCode::UNAUTHORIZED);

    let locked = common::send(&app, common::login_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(locked.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(locked.json()["error"]["code"], "rate_limited");

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    assert_eq!(auth_count(&body, "registration"), 2);
    assert_eq!(auth_count(&body, "sign_in_failure"), 1);
    assert_eq!(auth_count(&body, "sign_in_lockout"), 1);
    assert_eq!(auth_count(&body, "rate_limited"), 0);
}

#[sqlx::test]
async fn auth_counters_record_ip_rate_limiting_before_handlers(pool: PgPool) {
    let throttle = ThrottleConfig {
        auth_ip_max_requests: 1,
        auth_ip_window: Duration::from_secs(60),
        login_max_failures: 5,
        login_lockout: Duration::from_secs(900),
    };
    let app = common::setup_with_throttle(pool.clone(), throttle).await;
    let registration = common::send(
        &app,
        common::register_request("rate-limit-admin@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registration.status, StatusCode::CREATED);
    let admin_id = uuid::Uuid::parse_str(registration.json()["id"].as_str().expect("admin id"))
        .expect("admin UUID");
    sqlx::query(
        "insert into user_roles (user_id, role_id) select $1, id from roles where key = 'admin'",
    )
    .bind(admin_id)
    .execute(&pool)
    .await
    .expect("assign admin role");
    let admin_cookie = common::admin_login_cookie_from(
        &app,
        common::ip(9),
        "rate-limit-admin@example.com",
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

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    assert_eq!(auth_count(&body, "registration"), 1);
    assert_eq!(auth_count(&body, "rate_limited"), 1);
    assert_eq!(auth_count(&body, "sign_in_failure"), 0);
    assert_eq!(auth_count(&body, "sign_in_lockout"), 0);
}

#[sqlx::test]
async fn auth_counters_record_setup_completion(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool).await;
    let email = "telemetry-setup@example.com";
    let password = "Telemetry Setup Password 2026!";
    let response = common::send(&app, common::setup_api::admin_request(email, password)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    let setup_cookie = response.session_cookie_pair();
    let cookie = common::admin_login_cookie_with_password(&app, email, password).await;
    let overview = common::send(&app, common::monitoring::overview_request(Some(&cookie))).await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    assert_eq!(auth_count(&body, "setup_completed"), 1);
    assert_eq!(auth_count(&body, "registration"), 0);
    assert_eq!(auth_count(&body, "csrf_rejected"), 0);
    let metrics = rendered_metrics(&monitoring);
    assert!(
        metrics.contains("auth_events_total{event=\"setup_completed\"} 1"),
        "metrics:\n{metrics}"
    );
    let overview_text = overview.text();
    for secret in [email, password, cookie.as_str(), setup_cookie.as_str()] {
        assert!(
            !metrics.contains(secret),
            "sensitive value {secret:?} leaked into metrics:\n{metrics}"
        );
        assert!(
            !overview_text.contains(secret),
            "sensitive value {secret:?} leaked into overview:\n{overview_text}"
        );
    }
}
