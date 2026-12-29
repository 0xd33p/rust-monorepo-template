use std::{sync::Arc, time::Duration};

use app_backend::mail::MailSender;
use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;

use crate::{
    common,
    support::{
        hash_token, link_from_message, register_with_mail, setup_with_mail, token_from_message,
    },
};

async fn backdate_verification_token(pool: &PgPool, user_id: uuid::Uuid) {
    sqlx::query(
        "update email_verification_tokens set created_at = created_at - interval '2 minutes' where user_id = $1",
    )
    .bind(user_id)
    .execute(pool)
    .await
    .expect("backdate verification token");
}

#[sqlx::test]
async fn resend_records_fixed_database_operations_without_sensitive_data(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let (app, monitoring) = common::setup_with_monitoring_and_mail(
        pool.clone(),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let email = "resend-metrics@example.com";
    let (_, user_id, _) = register_with_mail(&app, &mailer, email, 20).await;
    backdate_verification_token(&pool, user_id).await;

    let resent = common::send(
        &app,
        common::resend_verification_request_from(common::ip(21), email),
    )
    .await;
    assert_eq!(resent.status, StatusCode::NO_CONTENT);
    assert!(resent.body.is_empty());
    let messages = mailer.wait_for_messages(2).await;
    let message = messages.last().expect("resent verification message");
    let link = link_from_message(message);
    let token = token_from_message(message);
    let hash = hash_token(&token);

    let metrics =
        String::from_utf8(monitoring.render().expect("render metrics")).expect("utf8 metrics");
    for operation in ["auth_user_lookup", "auth_email_verification_issue"] {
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
async fn resend_logs_omit_email_token_link_and_hash(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "resend-logs@example.com";
    let (_, user_id, _) = register_with_mail(&app, &mailer, email, 22).await;
    backdate_verification_token(&pool, user_id).await;

    let (buffer, _guard) = common::logging::capture_logs();
    let resent = common::send(
        &app,
        common::resend_verification_request_from(common::ip(23), email),
    )
    .with_current_subscriber()
    .await;
    assert_eq!(resent.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_messages(2).await;
    let message = messages.last().expect("resent verification message");
    let link = link_from_message(message);
    let token = token_from_message(message);
    let hash = hash_token(&token);
    tokio::time::sleep(Duration::from_millis(20)).await;

    let logs = buffer.contents();
    assert!(
        logs.contains("/api/auth/resend-verification"),
        "logs were: {logs}"
    );
    let body = resent.text();
    for secret in [email, token.as_str(), link.as_str(), hash.as_str()] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
        assert!(
            !body.contains(secret),
            "leaked {secret} in response: {body}"
        );
    }
}

#[sqlx::test]
async fn resend_delivery_failure_still_returns_204_and_logs_without_secrets(pool: PgPool) {
    let mailer = CaptureMailer::failing();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "resend-delivery-failure@example.com";
    let registered = common::send(
        &app,
        common::register_request_from(common::ip(24), email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let user_id = uuid::Uuid::parse_str(
        registered.json()["id"]
            .as_str()
            .expect("registered user id"),
    )
    .expect("valid UUID");
    mailer.wait_for_attempts(1).await;
    backdate_verification_token(&pool, user_id).await;

    let (buffer, _guard) = common::logging::capture_logs();
    let resent = common::send(
        &app,
        common::resend_verification_request_from(common::ip(25), email),
    )
    .with_current_subscriber()
    .await;
    assert_eq!(resent.status, StatusCode::NO_CONTENT);
    assert!(resent.body.is_empty());
    mailer.wait_for_attempts(2).await;
    tokio::time::sleep(Duration::from_millis(20)).await;

    let logs = buffer.contents();
    assert!(
        logs.contains("email verification email delivery failed"),
        "logs were: {logs}"
    );
    assert!(
        logs.contains("/api/auth/resend-verification"),
        "logs were: {logs}"
    );
    for secret in [email, "verify-email#token="] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
    }
}
