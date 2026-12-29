use std::{sync::Arc, time::Duration};

use app_backend::{
    config::PasswordResetConfig,
    mail::{MailMessage, MailSender},
};
use axum::{Router, http::StatusCode};
use common::mail::CaptureMailer;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub static LOG_CAPTURE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

pub fn reset_config(token_ttl_secs: u64, cooldown_secs: u64) -> PasswordResetConfig {
    PasswordResetConfig {
        token_ttl: Duration::from_secs(token_ttl_secs),
        cooldown: Duration::from_secs(cooldown_secs),
    }
}

pub async fn setup_with_mail(pool: PgPool, mailer: &CaptureMailer) -> Router {
    common::setup_with_password_reset(
        pool,
        reset_config(1800, 60),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await
}

pub async fn register_user(app: &Router, email: &str) -> Uuid {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid UUID")
}

pub fn token_from_message(message: &MailMessage) -> (String, String) {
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

pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub async fn request_reset_token(
    app: &Router,
    mailer: &CaptureMailer,
    email: &str,
    ip_last_octet: u8,
) -> String {
    let before = mailer.messages().len();
    let response = common::send(
        app,
        common::forgot_password_request_from(common::ip(ip_last_octet), email),
    )
    .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_messages(before + 1).await;
    token_from_message(messages.last().expect("reset message")).1
}

pub fn assert_invalid_token_response(response: &common::TestResponse) {
    assert_eq!(response.status, StatusCode::BAD_REQUEST);
    let body = response.json();
    assert_eq!(body["error"]["code"], "invalid_reset_token");
    assert_eq!(body["error"]["field"], "token");
}
