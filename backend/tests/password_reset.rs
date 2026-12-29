mod common;

use std::{sync::Arc, time::Duration};

static LOG_CAPTURE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

use app_backend::{
    background::{BackgroundTasks, spawn_session_cleanup},
    config::{PasswordResetConfig, ThrottleConfig},
    features::monitoring::Monitoring,
    mail::{MailMessage, MailSender},
};
use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use chrono::{DateTime, Utc};
use common::{logging::capture_logs, mail::CaptureMailer};
use serde_json::json;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;
use uuid::Uuid;

fn reset_config(token_ttl_secs: u64, cooldown_secs: u64) -> PasswordResetConfig {
    PasswordResetConfig {
        token_ttl: Duration::from_secs(token_ttl_secs),
        cooldown: Duration::from_secs(cooldown_secs),
    }
}

async fn register_user(app: &Router, email: &str) -> Uuid {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid UUID")
}

fn token_from_message(message: &MailMessage) -> (String, String) {
    let link = message
        .body
        .lines()
        .find(|line| {
            line.trim_start()
                .starts_with("http://localhost:5173/reset-password#token=")
        })
        .expect("reset link in email");
    let link = link.trim().to_owned();
    let token = link
        .split_once("#token=")
        .map(|(_, token)| token.to_owned())
        .expect("fragment token in reset link");
    (link, token)
}

fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

#[sqlx::test]
async fn forgot_returns_generic_204_and_sends_vietnamese_fragment_link(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let user_id = register_user(&app, "  Person@Example.com  ").await;
    mailer
        .wait_for_matches(CaptureMailer::is_verification_message, 1)
        .await;
    let attempts_after_registration = mailer.attempts();

    let unknown = common::send(&app, common::forgot_password_request("nobody@example.com")).await;
    assert_eq!(unknown.status, StatusCode::NO_CONTENT);
    assert!(unknown.body.is_empty());
    tokio::time::sleep(Duration::from_millis(20)).await;
    assert_eq!(mailer.attempts(), attempts_after_registration);
    assert_eq!(
        mailer
            .messages_matching(CaptureMailer::is_reset_message)
            .len(),
        0
    );

    let known = common::send(
        &app,
        common::forgot_password_request("  PERSON@Example.com  "),
    )
    .await;
    assert_eq!(known.status, StatusCode::NO_CONTENT);
    assert!(known.body.is_empty());
    assert_eq!(
        known.text(),
        unknown.text(),
        "known and unknown responses must be identical"
    );

    let messages = mailer.wait_for_reset_matches(1).await;
    assert_eq!(messages.len(), 1);
    let message = &messages[0];
    assert_eq!(message.to, "person@example.com");
    assert!(message.subject.contains("Đặt lại mật khẩu"));
    assert!(message.body.contains("hết hạn"));
    assert!(message.body.contains("30 phút"));
    let (link, token) = token_from_message(message);
    assert!(link.starts_with("http://localhost:5173/reset-password#token="));
    assert!(token.len() >= 43);
    assert!(
        token
            .chars()
            .all(|character| character.is_ascii_alphanumeric()
                || character == '-'
                || character == '_')
    );

    let (stored_hash, created_at, expires_at): (String, DateTime<Utc>, DateTime<Utc>) =
        sqlx::query_as(
            "select token_hash, created_at, expires_at from password_reset_tokens where user_id = $1",
        )
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("stored reset token");
    assert_eq!(stored_hash, hash_token(&token));
    assert_ne!(stored_hash, token);
    assert_eq!(stored_hash.len(), 64);
    assert_eq!((expires_at - created_at).num_seconds(), 1800);
}

#[sqlx::test]
async fn forgot_rejects_invalid_email_before_lookup_or_delivery(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    register_user(&app, "existing@example.com").await;
    mailer
        .wait_for_matches(CaptureMailer::is_verification_message, 1)
        .await;
    let attempts_after_registration = mailer.attempts();

    let overlong = format!("{}@example.com", "a".repeat(243));
    for email in [
        "",
        "not-an-email",
        "@example.com",
        "user@",
        "two@@example.com",
        "a b@example.com",
        overlong.as_str(),
    ] {
        let response = common::send(&app, common::forgot_password_request(email)).await;
        let body = response.json();
        assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY, "{email}");
        assert_eq!(body["error"]["code"], "validation_error");
        assert_eq!(body["error"]["field"], "email");
    }

    tokio::time::sleep(Duration::from_millis(20)).await;
    assert_eq!(mailer.attempts(), attempts_after_registration);
    let token_count: i64 = sqlx::query_scalar("select count(*) from password_reset_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(token_count, 0);
}

#[sqlx::test]
async fn forgot_enforces_csrf_and_per_ip_throttle(pool: PgPool) {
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
        .uri("/api/auth/password/forgot")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .body(Body::from(
            json!({ "email": "user@example.com" }).to_string(),
        ))
        .expect("valid request");
    let rejected = common::send(&app, missing_csrf).await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");

    for _ in 0..2 {
        let allowed = common::send(
            &app,
            common::forgot_password_request_from(common::ip(5), "user@example.com"),
        )
        .await;
        assert_eq!(allowed.status, StatusCode::NO_CONTENT);
    }
    let limited = common::send(
        &app,
        common::forgot_password_request_from(common::ip(5), "user@example.com"),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_ip = common::send(
        &app,
        common::forgot_password_request_from(common::ip(6), "user@example.com"),
    )
    .await;
    assert_eq!(other_ip.status, StatusCode::NO_CONTENT);
}

#[sqlx::test]
async fn cooldown_suppresses_resend_and_later_request_replaces_token(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let user_id = register_user(&app, "cooldown@example.com").await;

    let first = common::send(
        &app,
        common::forgot_password_request("cooldown@example.com"),
    )
    .await;
    assert_eq!(first.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_reset_matches(1).await;
    let (_, first_token) = token_from_message(&messages[0]);
    let first_hash = hash_token(&first_token);
    let attempts_after_first = mailer.attempts();

    let suppressed = common::send(
        &app,
        common::forgot_password_request("cooldown@example.com"),
    )
    .await;
    assert_eq!(suppressed.status, StatusCode::NO_CONTENT);
    assert!(suppressed.body.is_empty());
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert_eq!(mailer.attempts(), attempts_after_first);
    assert_eq!(
        mailer
            .messages_matching(CaptureMailer::is_reset_message)
            .len(),
        1
    );

    sqlx::query(
        "update password_reset_tokens set created_at = created_at - interval '2 minutes' where user_id = $1",
    )
    .bind(user_id)
    .execute(&pool)
    .await
    .expect("backdate reset token");

    let second = common::send(
        &app,
        common::forgot_password_request("cooldown@example.com"),
    )
    .await;
    assert_eq!(second.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_reset_matches(2).await;
    assert_eq!(messages.len(), 2);
    let (_, second_token) = token_from_message(&messages[1]);
    assert_ne!(second_token, first_token);

    let row_count: i64 = sqlx::query_scalar("select count(*) from password_reset_tokens")
        .fetch_one(&pool)
        .await
        .expect("token count");
    assert_eq!(row_count, 1);
    let stored_hash: String =
        sqlx::query_scalar("select token_hash from password_reset_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("stored hash");
    assert_eq!(stored_hash, hash_token(&second_token));
    let old_hash_count: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where token_hash = $1")
            .bind(&first_hash)
            .fetch_one(&pool)
            .await
            .expect("old hash count");
    assert_eq!(old_hash_count, 0);
}

#[sqlx::test]
async fn forgot_returns_503_when_mail_is_disabled_but_still_validates_email(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let invalid = common::send(&app, common::forgot_password_request("not-an-email")).await;
    assert_eq!(invalid.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(invalid.json()["error"]["code"], "validation_error");
    assert_eq!(invalid.json()["error"]["field"], "email");

    for email in ["known@example.com", "unknown@example.com"] {
        let response = common::send(&app, common::forgot_password_request(email)).await;
        let body = response.json();
        assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(body["error"]["code"], "service_unavailable");
        assert!(body["error"].get("field").is_none());
        assert!(
            !body["error"]["message"]
                .as_str()
                .unwrap_or_default()
                .is_empty()
        );
    }
}

#[sqlx::test]
async fn delivery_failure_still_returns_204_and_logs_without_secrets(pool: PgPool) {
    let mailer = CaptureMailer::failing();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let email = "delivery-secret@example.com";
    register_user(&app, email).await;
    mailer.wait_for_attempts(1).await;
    let attempts_before = mailer.attempts();

    let _log_guard = LOG_CAPTURE_LOCK.lock().await;
    let (buffer, _guard) = capture_logs();

    let response = common::send(&app, common::forgot_password_request(email))
        .with_current_subscriber()
        .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert!(response.body.is_empty());
    mailer.wait_for_attempts(attempts_before + 1).await;
    tokio::time::sleep(Duration::from_millis(20)).await;

    let logs = buffer.contents();
    assert!(
        logs.contains("password reset email delivery failed"),
        "logs were: {logs}"
    );
    assert!(
        logs.contains("/api/auth/password/forgot"),
        "logs were: {logs}"
    );
    assert!(!logs.contains(email), "logs were: {logs}");
    assert!(!logs.contains("reset-password#token="), "logs were: {logs}");
    assert!(!logs.contains("SMTP_PASSWORD"), "logs were: {logs}");
}

#[sqlx::test]
async fn successful_delivery_does_not_log_email_token_or_link(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let email = "log-free@example.com";
    register_user(&app, email).await;

    let _log_guard = LOG_CAPTURE_LOCK.lock().await;
    let (buffer, _guard) = capture_logs();

    let response = common::send(&app, common::forgot_password_request(email))
        .with_current_subscriber()
        .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_reset_matches(1).await;
    let (link, token) = token_from_message(&messages[0]);
    tokio::time::sleep(Duration::from_millis(20)).await;

    let logs = buffer.contents();
    let body = response.text();
    assert!(
        logs.contains("/api/auth/password/forgot"),
        "logs were: {logs}"
    );
    for secret in [email, link.as_str(), token.as_str(), "SMTP_PASSWORD"] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
        assert!(
            !body.contains(secret),
            "leaked {secret} in response: {body}"
        );
    }
}

#[sqlx::test]
async fn expired_reset_tokens_are_removed_by_background_cleanup(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let expired_user = register_user(&app, "expired-cleanup@example.com").await;
    let active_user = register_user(&app, "active-cleanup@example.com").await;
    for email in ["expired-cleanup@example.com", "active-cleanup@example.com"] {
        let response = common::send(&app, common::forgot_password_request(email)).await;
        assert_eq!(response.status, StatusCode::NO_CONTENT);
    }
    mailer.wait_for_reset_matches(2).await;

    sqlx::query(
        r#"
        update password_reset_tokens
        set created_at = now() - interval '2 hours',
            expires_at = now() - interval '1 hour'
        where user_id = $1
        "#,
    )
    .bind(expired_user)
    .execute(&pool)
    .await
    .expect("expire reset token");

    let monitoring = Monitoring::with_pool(pool.clone());
    let mut tasks = BackgroundTasks::new();
    spawn_session_cleanup(
        &mut tasks,
        pool.clone(),
        monitoring,
        Duration::from_millis(25),
    );
    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
    loop {
        let expired_count: i64 =
            sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
                .bind(expired_user)
                .fetch_one(&pool)
                .await
                .expect("expired token count");
        if expired_count == 0 {
            break;
        }
        assert!(
            tokio::time::Instant::now() < deadline,
            "expired reset token was not removed by cleanup"
        );
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    let active_count: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
            .bind(active_user)
            .fetch_one(&pool)
            .await
            .expect("active token count");
    assert_eq!(active_count, 1);
    tokio::time::timeout(Duration::from_secs(1), tasks.abort_all())
        .await
        .expect("cleanup task should stop promptly");
}

#[sqlx::test]
async fn forgot_records_fixed_database_operation_without_sensitive_data(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let (app, monitoring) = common::setup_with_monitoring_and_mail(
        pool.clone(),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let admin_password = "Admin Password 2026!!";
    let setup = common::send(
        &app,
        common::setup_api::admin_request("password-reset-admin@example.com", admin_password),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let admin_cookie = common::admin_login_cookie_with_password(
        &app,
        "password-reset-admin@example.com",
        admin_password,
    )
    .await;
    let email = "password-reset-metrics@example.com";
    register_user(&app, email).await;

    let response = common::send(&app, common::forgot_password_request(email)).await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_reset_matches(1).await;
    let (link, token) = token_from_message(&messages[0]);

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
        .find(|entry| entry["operation"] == "auth_password_forgot")
        .expect("auth_password_forgot operation");
    assert!(entry["requests"].as_u64().is_some_and(|count| count >= 1));
    assert_eq!(entry["errors"], 0);

    let metrics =
        String::from_utf8(monitoring.render().expect("render metrics")).expect("utf8 metrics");
    assert!(
        metrics.contains(
            "database_operation_duration_seconds_count{operation=\"auth_password_forgot\"}"
        ),
        "metrics were:\n{metrics}"
    );
    let overview_text = overview.text();
    for secret in [email, link.as_str(), token.as_str(), admin_password] {
        assert!(!metrics.contains(secret), "leaked {secret} into metrics");
        assert!(
            !overview_text.contains(secret),
            "leaked {secret} into overview"
        );
    }
}
