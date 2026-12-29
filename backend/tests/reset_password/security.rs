use std::{sync::Arc, time::Duration};

use app_backend::{config::ThrottleConfig, mail::MailSender};
use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use common::mail::CaptureMailer;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common,
    support::{assert_invalid_token_response, register_user},
};

#[sqlx::test]
async fn reset_enforces_csrf_and_per_ip_throttle(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let throttle = ThrottleConfig {
        auth_ip_max_requests: 2,
        auth_ip_window: Duration::from_secs(60),
        ..ThrottleConfig::default()
    };
    let app = common::setup_with_throttle_and_mail(
        pool.clone(),
        throttle,
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;

    let missing_csrf = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/password/reset")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .body(Body::from(
            json!({ "token": "unknown-token", "new_password": "Reset Throttle Password 2026!" })
                .to_string(),
        ))
        .expect("valid request");
    let rejected = common::send(&app, missing_csrf).await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");

    for _ in 0..2 {
        let allowed = common::send(
            &app,
            common::reset_password_request_from(
                common::ip(5),
                "unknown-token",
                "Reset Throttle Password 2026!",
            ),
        )
        .await;
        assert_invalid_token_response(&allowed);
    }
    let limited = common::send(
        &app,
        common::reset_password_request_from(
            common::ip(5),
            "unknown-token",
            "Reset Throttle Password 2026!",
        ),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_ip = common::send(
        &app,
        common::reset_password_request_from(
            common::ip(6),
            "unknown-token",
            "Reset Throttle Password 2026!",
        ),
    )
    .await;
    assert_invalid_token_response(&other_ip);
}

#[sqlx::test]
async fn reset_records_fixed_database_operation_without_sensitive_data(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let (app, monitoring) = common::setup_with_monitoring_and_mail(
        pool.clone(),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let admin_password = "Admin Password 2026!!";
    let setup = common::send(
        &app,
        common::setup_api::admin_request("reset-admin@example.com", admin_password),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let admin_cookie =
        common::admin_login_cookie_with_password(&app, "reset-admin@example.com", admin_password)
            .await;
    let email = "reset-metrics@example.com";
    register_user(&app, email).await;

    let forgot = common::send(
        &app,
        common::forgot_password_request_from(common::ip(20), email),
    )
    .await;
    assert_eq!(forgot.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_reset_matches(1).await;
    let (link, token) = crate::support::token_from_message(&messages[0]);
    let new_password = "Brand New Password 2026!!";
    let reset = common::send(
        &app,
        common::reset_password_request_from(common::ip(21), &token, new_password),
    )
    .await;
    assert_eq!(reset.status, StatusCode::NO_CONTENT);

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let operations = body["database"]["operations"]
        .as_array()
        .expect("database.operations array");
    let entry = operations
        .iter()
        .find(|entry| entry["operation"] == "auth_password_reset")
        .expect("auth_password_reset operation");
    assert!(entry["requests"].as_u64().is_some_and(|count| count >= 1));
    assert_eq!(entry["errors"], 0);

    let metrics =
        String::from_utf8(monitoring.render().expect("render metrics")).expect("utf8 metrics");
    assert!(
        metrics.contains(
            "database_operation_duration_seconds_count{operation=\"auth_password_reset\"}"
        ),
        "metrics were:\n{metrics}"
    );
    let overview_text = overview.text();
    for secret in [
        email,
        link.as_str(),
        token.as_str(),
        admin_password,
        new_password,
    ] {
        assert!(!metrics.contains(secret), "leaked {secret} into metrics");
        assert!(
            !overview_text.contains(secret),
            "leaked {secret} into overview"
        );
    }
}
