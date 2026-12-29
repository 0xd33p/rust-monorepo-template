use std::{sync::Arc, time::Duration};

use app_backend::{
    config::EmailVerificationConfig,
    mail::{MailMessage, MailSender},
};
use axum::{Router, http::StatusCode};
use common::mail::CaptureMailer;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub fn verification_config(token_ttl_secs: u64, cooldown_secs: u64) -> EmailVerificationConfig {
    EmailVerificationConfig {
        token_ttl: Duration::from_secs(token_ttl_secs),
        cooldown: Duration::from_secs(cooldown_secs),
    }
}

pub async fn setup_with_mail(pool: PgPool, mailer: &CaptureMailer) -> Router {
    common::setup_with_email_verification(
        pool,
        verification_config(86400, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await
}

pub async fn register_with_mail(
    app: &Router,
    mailer: &CaptureMailer,
    email: &str,
    ip_octet: u8,
) -> (common::TestResponse, Uuid, String) {
    let before = mailer.messages().len();
    let response = common::send(
        app,
        common::register_request_from(common::ip(ip_octet), email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid UUID");
    let messages = mailer.wait_for_messages(before + 1).await;
    let token = token_from_message(messages.last().expect("verification message"));
    (response, user_id, token)
}

pub fn link_from_message(message: &MailMessage) -> String {
    let link = message
        .body
        .lines()
        .find(|line| {
            line.trim_start()
                .starts_with("http://localhost:5173/verify-email#token=")
        })
        .expect("verification link in email");
    link.trim().to_owned()
}

pub fn token_from_message(message: &MailMessage) -> String {
    link_from_message(message)
        .split_once("#token=")
        .map(|(_, token)| token.to_owned())
        .expect("fragment token in verification link")
}

pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub fn assert_invalid_verification_token(response: &common::TestResponse) {
    assert_eq!(response.status, StatusCode::BAD_REQUEST);
    let body = response.json();
    assert_eq!(body["error"]["code"], "invalid_verification_token");
    assert_eq!(body["error"]["field"], "token");
}

pub fn assert_validation_token_error(response: &common::TestResponse) {
    assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY);
    let body = response.json();
    assert_eq!(body["error"]["code"], "validation_error");
    assert_eq!(body["error"]["field"], "token");
}

pub async fn backdate_verification_token(pool: &PgPool, user_id: Uuid, seconds_ago: i64) {
    sqlx::query(
        r#"
        update email_verification_tokens
        set created_at = now() - ($2::bigint::double precision * interval '1 second')
        where user_id = $1
        "#,
    )
    .bind(user_id)
    .bind(seconds_ago)
    .execute(pool)
    .await
    .expect("backdate verification token");
}

pub async fn assert_no_new_mail(mailer: &CaptureMailer, attempts: usize, messages: usize) {
    let deadline = tokio::time::Instant::now() + Duration::from_millis(60);
    while tokio::time::Instant::now() < deadline {
        assert_eq!(mailer.attempts(), attempts, "unexpected mail attempt");
        assert_eq!(mailer.messages().len(), messages, "unexpected mail message");
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
}
