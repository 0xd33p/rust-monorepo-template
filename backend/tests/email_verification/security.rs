use std::{sync::Arc, time::Duration};

use app_backend::{config::ThrottleConfig, mail::MailSender};
use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use common::mail::CaptureMailer;
use serde_json::json;
use sha2::Digest;
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;

use crate::{
    common,
    support::{
        assert_invalid_verification_token, link_from_message, register_with_mail, setup_with_mail,
    },
};

#[sqlx::test]
async fn verify_enforces_csrf_and_per_ip_throttle(pool: PgPool) {
    let throttle = ThrottleConfig {
        auth_ip_max_requests: 2,
        auth_ip_window: Duration::from_secs(60),
        ..ThrottleConfig::default()
    };
    let app = common::setup_with_throttle(pool, throttle).await;
    let token = "A".repeat(43);

    let missing_csrf = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/verify-email")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .body(Body::from(json!({ "token": token }).to_string()))
        .expect("valid request");
    let rejected = common::send(&app, missing_csrf).await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");

    for _ in 0..2 {
        let allowed = common::send(
            &app,
            common::verify_email_request_from(common::ip(5), &token),
        )
        .await;
        assert_invalid_verification_token(&allowed);
    }
    let limited = common::send(
        &app,
        common::verify_email_request_from(common::ip(5), &token),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_ip = common::send(
        &app,
        common::verify_email_request_from(common::ip(6), &token),
    )
    .await;
    assert_invalid_verification_token(&other_ip);
}

#[sqlx::test]
async fn verification_records_fixed_database_operations_without_sensitive_data(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let (app, monitoring) = common::setup_with_monitoring_and_mail(
        pool.clone(),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let email = "verify-metrics@example.com";
    let (_, user_id, token) = register_with_mail(&app, &mailer, email, 20).await;
    let message = mailer.messages().pop().expect("verification message");
    let link = link_from_message(&message);

    let verified = common::send(
        &app,
        common::verify_email_request_from(common::ip(21), &token),
    )
    .await;
    assert_eq!(verified.status, StatusCode::NO_CONTENT);
    let hash = hex::encode(sha2::Sha256::digest(token.as_bytes()));
    let _ = user_id;

    let metrics =
        String::from_utf8(monitoring.render().expect("render metrics")).expect("utf8 metrics");
    for operation in [
        "auth_email_verification_issue",
        "auth_email_verification_verify",
    ] {
        let needle =
            format!("database_operation_duration_seconds_count{{operation=\"{operation}\"}}");
        assert!(metrics.contains(&needle), "missing {needle} in:\n{metrics}");
    }
    for secret in [
        email,
        token.as_str(),
        link.as_str(),
        hash.as_str(),
        "verification email",
    ] {
        assert!(
            !metrics.contains(secret),
            "leaked {secret} into metrics:\n{metrics}"
        );
    }
}

#[sqlx::test]
async fn verification_logs_omit_token_link_email_and_hash(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "verify-logs@example.com";
    let (_, _, token) = register_with_mail(&app, &mailer, email, 22).await;
    let message = mailer.messages().pop().expect("verification message");
    let link = link_from_message(&message);
    let hash = hex::encode(sha2::Sha256::digest(token.as_bytes()));

    let (buffer, _guard) = common::logging::capture_logs();
    let verified = common::send(
        &app,
        common::verify_email_request_from(common::ip(23), &token),
    )
    .with_current_subscriber()
    .await;
    assert_eq!(verified.status, StatusCode::NO_CONTENT);
    let logs = buffer.contents();
    assert!(logs.contains("/api/auth/verify-email"), "logs were: {logs}");
    for secret in [email, token.as_str(), link.as_str(), hash.as_str()] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
    }
}
