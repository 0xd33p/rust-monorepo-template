use std::{sync::Arc, time::Duration};

use app_backend::{config::PasswordResetConfig, mail::MailSender};
use axum::{Router, http::StatusCode};
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::common;

pub const OLD_PASSWORD: &str = "Original Password 2026!";
pub const NEW_PASSWORD: &str = "Replacement Password 2026!";

pub async fn setup_with_mail(pool: PgPool, mailer: &CaptureMailer) -> Router {
    common::setup_with_password_reset(
        pool,
        PasswordResetConfig {
            token_ttl: Duration::from_secs(1800),
            cooldown: Duration::from_secs(60),
        },
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await
}

pub async fn request_reset_token(app: &Router, mailer: &CaptureMailer, email: &str) -> String {
    let before = mailer
        .messages_matching(CaptureMailer::is_reset_message)
        .len();
    let response = common::send(
        app,
        common::forgot_password_request_from(common::ip(200), email),
    )
    .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    let messages = mailer.wait_for_reset_matches(before + 1).await;
    let body = &messages.last().expect("reset message").body;
    let link = body
        .lines()
        .find(|line| line.trim_start().contains("/reset-password#token="))
        .expect("reset link in email")
        .trim();
    link.split_once("#token=")
        .map(|(_, token)| token.to_owned())
        .expect("fragment token")
}

pub async fn reset_password(app: &Router, mailer: &CaptureMailer, email: &str, new_password: &str) {
    let token = request_reset_token(app, mailer, email).await;
    let response = common::send(
        app,
        common::reset_password_request_from(common::ip(201), &token, new_password),
    )
    .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert!(response.body.is_empty());
    assert!(response.set_cookies().is_empty());
}

pub fn assert_unauthorized(response: &common::TestResponse, label: &str) {
    assert_eq!(response.status, StatusCode::UNAUTHORIZED, "{label}");
    assert_eq!(
        response.json()["error"]["code"],
        "unauthorized",
        "{label} error code"
    );
}

pub fn assert_session_cleared(response: &common::TestResponse, label: &str) {
    let cleared = response
        .set_cookies()
        .into_iter()
        .find(|cookie| cookie.starts_with("session="))
        .unwrap_or_else(|| panic!("{label} should clear the session cookie"));
    let lowered = cleared.to_ascii_lowercase();
    assert!(
        lowered.contains("max-age=0") || cleared.contains("Expires=Thu, 01 Jan 1970"),
        "{label} Set-Cookie should remove the session cookie: {cleared}"
    );
}

pub fn assert_version_hidden(response: &common::TestResponse, label: &str) {
    assert!(
        !response.text().contains("password_version"),
        "{label} must not expose password_version"
    );
}
