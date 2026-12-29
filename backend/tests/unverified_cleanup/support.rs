use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub const USER_ROLES: &str = "select count(*) from user_roles where user_id = $1";
pub const NOTES: &str = "select count(*) from notes where owner_id = $1";
pub const LOGIN_THROTTLE: &str = "select count(*) from login_throttle where user_id = $1";
pub const RESET_TOKENS: &str = "select count(*) from password_reset_tokens where user_id = $1";
pub const VERIFICATION_TOKENS: &str =
    "select count(*) from email_verification_tokens where user_id = $1";

pub const DEPENDENTS: [(&str, &str); 5] = [
    ("user_roles", USER_ROLES),
    ("notes", NOTES),
    ("login_throttle", LOGIN_THROTTLE),
    ("password_reset_tokens", RESET_TOKENS),
    ("email_verification_tokens", VERIFICATION_TOKENS),
];

pub async fn register(app: &Router, email: &str, ip_octet: u8) -> (Uuid, String) {
    let response = common::send(
        app,
        common::register_request_from(common::ip(ip_octet), email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    let id = Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid UUID");
    (id, response.session_cookie_pair())
}

pub async fn backdate_user_created_at(pool: &PgPool, user_id: Uuid, interval: &str) {
    sqlx::query("update users set created_at = now() - $2::interval where id = $1")
        .bind(user_id)
        .bind(interval)
        .execute(pool)
        .await
        .expect("backdate user created_at");
}

pub async fn user_exists(pool: &PgPool, user_id: Uuid) -> bool {
    sqlx::query_scalar("select exists (select 1 from users where id = $1)")
        .bind(user_id)
        .fetch_one(pool)
        .await
        .expect("user existence")
}

pub async fn count(pool: &PgPool, query: &'static str, user_id: Uuid) -> i64 {
    sqlx::query_scalar(query)
        .bind(user_id)
        .fetch_one(pool)
        .await
        .expect("row count")
}
