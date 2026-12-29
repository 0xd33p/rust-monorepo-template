use argon2::password_hash::PasswordVerifier;
use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{request_reset_token, setup_with_mail},
};

#[sqlx::test]
async fn reset_updates_hash_clears_lockout_deletes_tokens_and_creates_no_session(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-success@example.com";
    let old_password = "Old Password 2026!!";
    let registered = common::send(&app, common::register_request(email, old_password)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(registered.json()["id"].as_str().expect("user id")).expect("valid UUID");
    let old_hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("old password hash");
    let sessions_before: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");

    for index in 0..5u8 {
        let failed = common::send(
            &app,
            common::login_request_from(common::ip(60 + index), email, "wrong password 123"),
        )
        .await;
        assert_eq!(failed.status, StatusCode::UNAUTHORIZED);
    }
    let locked = common::send(
        &app,
        common::login_request_from(common::ip(70), email, old_password),
    )
    .await;
    assert_eq!(locked.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(locked.json()["error"]["code"], "rate_limited");

    let token = request_reset_token(&app, &mailer, email, 80).await;
    let new_password = "New Reset Password 2026!";
    let reset = common::send(
        &app,
        common::reset_password_request_from(common::ip(81), &token, new_password),
    )
    .await;
    assert_eq!(reset.status, StatusCode::NO_CONTENT);
    assert!(reset.body.is_empty());
    assert!(reset.set_cookies().is_empty());

    let new_hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("new password hash");
    assert_ne!(new_hash, old_hash);
    assert_ne!(new_hash, new_password);
    assert!(new_hash.starts_with("$argon2id$"));
    let argon2_ok = argon2::Argon2::default()
        .verify_password(new_password.as_bytes(), new_hash.as_str())
        .is_ok();
    assert!(argon2_ok);

    let token_count: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("token count");
    assert_eq!(token_count, 0);
    let throttle_count: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("throttle count");
    assert_eq!(throttle_count, 0);
    let sessions_after: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(sessions_after, sessions_before);

    let old_login = common::send(
        &app,
        common::login_request_from(common::ip(82), email, old_password),
    )
    .await;
    assert_eq!(old_login.status, StatusCode::UNAUTHORIZED);
    assert_eq!(old_login.json()["error"]["code"], "invalid_credentials");

    let new_login = common::send(
        &app,
        common::login_request_from(common::ip(83), email, new_password),
    )
    .await;
    assert_eq!(new_login.status, StatusCode::OK);
    assert_eq!(new_login.json()["email"], email);
}
