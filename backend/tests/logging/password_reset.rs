use std::{sync::Arc, time::Duration};

use crate::common::{self, logging::LogBuffer, mail::CaptureMailer};
use app_backend::{
    config::PasswordResetConfig,
    mail::{MailMessage, MailSender},
};
use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

fn reset_config() -> PasswordResetConfig {
    PasswordResetConfig {
        token_ttl: Duration::from_secs(1800),
        cooldown: Duration::from_secs(60),
    }
}

fn token_from_message(message: &MailMessage) -> String {
    message
        .body
        .lines()
        .find_map(|line| line.trim().split_once("#token="))
        .map(|(_, token)| token.to_owned())
        .expect("reset link token in email")
}

#[sqlx::test]
async fn password_reset_logs_omit_token_password_and_email(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_password_reset(
        pool.clone(),
        reset_config(),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let email = "reset-log-free@example.com";
    let registered = common::send(
        &app,
        common::register_request(email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(registered.json()["id"].as_str().expect("user id")).expect("valid UUID");
    assert_eq!(
        common::send(&app, common::forgot_password_request(email))
            .await
            .status,
        StatusCode::NO_CONTENT
    );
    let messages = mailer.wait_for_messages(1).await;
    let token = token_from_message(&messages[0]);
    let stored_hash: String =
        sqlx::query_scalar("select token_hash from password_reset_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("stored reset token hash");
    assert_eq!(stored_hash.len(), 64);
    let new_password = "Reset Log Secret 2026!!";

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = common::send(
        &app,
        common::reset_password_request_from(common::ip(101), &token, new_password),
    )
    .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);

    let logs = buffer.contents();
    assert!(
        logs.contains("/api/auth/password/reset"),
        "logs were: {logs}"
    );
    for secret in [email, token.as_str(), new_password, "argon2"] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
    }
}
