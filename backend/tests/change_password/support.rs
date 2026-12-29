use std::time::Duration;

use app_backend::config::ThrottleConfig;
use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub const CURRENT_PASSWORD: &str = "Current Password 2026!";
pub const NEW_PASSWORD: &str = "Brand New Password 2026!";
pub const WEAK_PASSWORD: &str = "short";

pub async fn register_cookie(app: &Router, email: &str, password: &str) -> String {
    let response = common::send(app, common::register_request(email, password)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    response.session_cookie_pair()
}

pub async fn user_id(pool: &PgPool, email: &str) -> Uuid {
    sqlx::query_scalar("select id from users where email = $1")
        .bind(email)
        .fetch_one(pool)
        .await
        .expect("user id")
}

pub async fn insert_reset_token(pool: &PgPool, user_id: Uuid) {
    let token_hash = "b".repeat(64);
    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '30 minutes')",
    )
    .bind(user_id)
    .bind(&token_hash)
    .execute(pool)
    .await
    .expect("reset token row");
}

pub fn password_matches(password: &str, hash: &str) -> bool {
    argon2::password_hash::PasswordVerifier::verify_password(
        &argon2::Argon2::default(),
        password.as_bytes(),
        hash,
    )
    .is_ok()
}

pub fn throttle(max_failures: u32, lockout: Duration) -> ThrottleConfig {
    ThrottleConfig {
        auth_ip_max_requests: 100,
        auth_ip_window: Duration::from_secs(60),
        login_max_failures: max_failures,
        login_lockout: lockout,
    }
}

pub fn assert_invalid_current_password(response: &common::TestResponse) {
    assert_eq!(response.status, StatusCode::BAD_REQUEST);
    let body = response.json();
    assert_eq!(body["error"]["code"], "invalid_current_password");
    assert_eq!(body["error"]["field"], "current_password");
}

pub fn assert_invalid_new_password(response: &common::TestResponse) {
    assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY);
    let body = response.json();
    assert_eq!(body["error"]["code"], "validation_error");
    assert_eq!(body["error"]["field"], "new_password");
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
