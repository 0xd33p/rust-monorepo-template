mod common;

use argon2::{Argon2, password_hash::PasswordVerifier};
use axum::{Router, http::StatusCode};
use sqlx::PgPool;

async fn register_with_password(app: &Router, email: &str, password: &str) -> common::TestResponse {
    common::send(app, common::register_request(email, password)).await
}

#[sqlx::test]
async fn password_requires_15_to_128_unicode_characters(pool: PgPool) {
    let app = common::setup(pool).await;

    let too_short = register_with_password(&app, "short@example.com", &"é".repeat(14)).await;
    assert_eq!(too_short.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(too_short.json()["error"]["code"], "validation_error");
    assert_eq!(too_short.json()["error"]["field"], "password");

    let fifteen_unicode =
        register_with_password(&app, "unicode@example.com", &"é".repeat(15)).await;
    assert_eq!(fifteen_unicode.status, StatusCode::CREATED);

    let max_length = format!("{}Z9!", "n".repeat(125));
    assert_eq!(max_length.chars().count(), 128);
    let at_limit = register_with_password(&app, "max@example.com", &max_length).await;
    assert_eq!(at_limit.status, StatusCode::CREATED);

    let too_long = format!("{}Z9!", "n".repeat(126));
    assert_eq!(too_long.chars().count(), 129);
    let over_limit = register_with_password(&app, "over@example.com", &too_long).await;
    assert_eq!(over_limit.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(over_limit.json()["error"]["field"], "password");
}

#[sqlx::test]
async fn password_allows_spaces_and_is_never_trimmed(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let password = "  spaced pass  ";
    assert_eq!(password.chars().count(), 15);

    let response = register_with_password(&app, "spaces@example.com", password).await;
    assert_eq!(response.status, StatusCode::CREATED);

    let password_hash: String =
        sqlx::query_scalar("select password_hash from users where email = $1")
            .bind("spaces@example.com")
            .fetch_one(&pool)
            .await
            .expect("stored hash");

    assert!(
        Argon2::default()
            .verify_password(password.as_bytes(), password_hash.as_str())
            .is_ok()
    );
    assert!(
        Argon2::default()
            .verify_password(password.trim().as_bytes(), password_hash.as_str())
            .is_err()
    );
}

#[sqlx::test]
async fn common_passwords_are_rejected(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    for (email, password) in [
        ("common@example.com", "passwordpassword"),
        ("common-case@example.com", "PasswordPassword"),
        ("common-upper@example.com", "1234567890qweasd"),
    ] {
        let response = register_with_password(&app, email, password).await;
        let body = response.json();
        assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY);
        assert_eq!(body["error"]["code"], "validation_error");
        assert_eq!(body["error"]["field"], "password");
    }

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
}
