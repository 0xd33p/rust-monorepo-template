use std::sync::Arc;

use app_backend::mail::MailSender;
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use common::mail::CaptureMailer;
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;
use uuid::Uuid;

use crate::{
    common,
    support::{
        hash_token, link_from_message, register_with_mail, setup_with_mail, token_from_message,
        verification_config,
    },
};

#[sqlx::test]
async fn registration_creates_unverified_user_sends_link_and_stores_only_hash(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;

    let response = common::send(
        &app,
        common::register_request_from(
            common::ip(2),
            "  New@Verification.com  ",
            common::VALID_PASSWORD,
        ),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let body = response.json();
    assert_eq!(body["email"], "new@verification.com");
    assert_eq!(body["email_verified"], false);
    let user_id = Uuid::parse_str(body["id"].as_str().expect("user id")).expect("valid UUID");
    DateTime::parse_from_rfc3339(body["created_at"].as_str().expect("created_at"))
        .expect("RFC 3339 timestamp");
    assert_eq!(
        body.as_object()
            .expect("object")
            .keys()
            .cloned()
            .collect::<Vec<_>>(),
        vec!["created_at", "email", "email_verified", "id"]
    );
    let cookie = response.session_cookie_pair();

    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_none());
    assert_eq!(
        common::database::user_roles(&pool, user_id).await,
        vec!["member".to_owned()]
    );

    let message = mailer
        .wait_for_messages(1)
        .await
        .pop()
        .expect("verification message");
    assert_eq!(message.to, "new@verification.com");
    assert!(message.subject.contains("Xác minh"));
    assert!(message.body.contains("24 giờ"));
    assert!(message.body.contains("hết hạn"));
    let link = link_from_message(&message);
    assert!(link.starts_with("http://localhost:5173/verify-email#token="));
    let token = token_from_message(&message);
    assert!(token.len() >= 43);
    assert!(
        token
            .chars()
            .all(|character| character.is_ascii_alphanumeric()
                || character == '-'
                || character == '_')
    );
    assert!(!response.text().contains(&token));

    let (stored_hash, created_at, expires_at): (String, DateTime<Utc>, DateTime<Utc>) =
        sqlx::query_as(
            "select token_hash, created_at, expires_at from email_verification_tokens where user_id = $1",
        )
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("stored verification token");
    assert_eq!(stored_hash, hash_token(&token));
    assert_ne!(stored_hash, token);
    assert_eq!(stored_hash.len(), 64);
    assert_eq!((expires_at - created_at).num_seconds(), 86400);

    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email_verified"], false);
    assert_eq!(
        me.json()["permissions"],
        serde_json::json!(common::database::role_permission_codes(&pool, "member").await)
    );
}

#[sqlx::test]
async fn registration_respects_configured_verification_lifetime(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_email_verification(
        pool.clone(),
        verification_config(3600, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;

    let (_, user_id, _) = register_with_mail(&app, &mailer, "lifetime@example.com", 3).await;
    let (created_at, expires_at): (DateTime<Utc>, DateTime<Utc>) = sqlx::query_as(
        "select created_at, expires_at from email_verification_tokens where user_id = $1",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .expect("verification token lifetime");
    assert_eq!((expires_at - created_at).num_seconds(), 3600);
    let message = mailer.messages().pop().expect("verification message");
    assert!(message.body.contains("1 giờ"));
}

#[sqlx::test]
async fn registration_without_smtp_succeeds_and_logs_skipped_delivery(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "no-smtp@example.com";

    let (buffer, _guard) = common::logging::capture_logs();
    let response = common::send(
        &app,
        common::register_request_from(common::ip(4), email, common::VALID_PASSWORD),
    )
    .with_current_subscriber()
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    assert_eq!(response.json()["email_verified"], false);
    let token_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 0);
    let logs = buffer.contents();
    assert!(
        logs.contains("email verification email skipped"),
        "logs were: {logs}"
    );
    for secret in [email, common::VALID_PASSWORD] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
    }
}

#[sqlx::test]
async fn registration_survives_verification_email_delivery_failure(pool: PgPool) {
    let mailer = CaptureMailer::failing();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "delivery-failure@example.com";

    let (buffer, _guard) = common::logging::capture_logs();
    let response = common::send(
        &app,
        common::register_request_from(common::ip(5), email, common::VALID_PASSWORD),
    )
    .with_current_subscriber()
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    assert_eq!(response.json()["email_verified"], false);
    mailer.wait_for_attempts(1).await;
    tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    let logs = buffer.contents();
    assert!(
        logs.contains("email verification email delivery failed"),
        "logs were: {logs}"
    );
    assert!(!logs.contains(email), "leaked email in logs: {logs}");
    let token_count: i64 = sqlx::query_scalar("select count(*) from email_verification_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 1);
}
