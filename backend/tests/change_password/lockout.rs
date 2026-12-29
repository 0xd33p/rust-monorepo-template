use std::time::Duration;

use axum::http::StatusCode;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        CURRENT_PASSWORD, NEW_PASSWORD, assert_invalid_current_password, register_cookie, throttle,
        user_id,
    },
};

#[sqlx::test]
async fn repeated_wrong_current_passwords_lock_the_user_and_block_change(pool: PgPool) {
    let app =
        common::setup_with_throttle(pool.clone(), throttle(3, Duration::from_millis(500))).await;
    let email = "change-lockout@example.com";
    let cookie = register_cookie(&app, email, CURRENT_PASSWORD).await;
    let id = user_id(&pool, email).await;

    for index in 0..3u8 {
        let response = common::send(
            &app,
            common::change_password_request_from(
                common::ip(10 + index),
                Some(&cookie),
                "Wrong Current Password 2026!",
                NEW_PASSWORD,
            ),
        )
        .await;
        assert_invalid_current_password(&response);
    }

    let locked_change = common::send(
        &app,
        common::change_password_request_from(
            common::ip(20),
            Some(&cookie),
            CURRENT_PASSWORD,
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(locked_change.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(locked_change.json()["error"]["code"], "rate_limited");
    assert!(locked_change.json()["error"].get("field").is_none());

    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password version");
    assert_eq!(version, 1);
    let hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password hash");
    let current_ok = argon2::password_hash::PasswordVerifier::verify_password(
        &argon2::Argon2::default(),
        CURRENT_PASSWORD.as_bytes(),
        hash.as_str(),
    )
    .is_ok();
    assert!(current_ok, "locked change must not alter the password");

    tokio::time::sleep(Duration::from_millis(600)).await;

    let recovered = common::send(
        &app,
        common::change_password_request_from(
            common::ip(21),
            Some(&cookie),
            CURRENT_PASSWORD,
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(recovered.status, StatusCode::NO_CONTENT);
    let throttle_rows: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(id)
            .fetch_one(&pool)
            .await
            .expect("throttle rows");
    assert_eq!(throttle_rows, 0);
}

#[sqlx::test]
async fn successful_change_clears_existing_failures(pool: PgPool) {
    let app = common::setup_with_throttle(pool.clone(), throttle(5, Duration::from_secs(60))).await;
    let email = "change-clears-failures@example.com";
    let cookie = register_cookie(&app, email, CURRENT_PASSWORD).await;
    let id = user_id(&pool, email).await;

    for index in 0..2u8 {
        let response = common::send(
            &app,
            common::change_password_request_from(
                common::ip(30 + index),
                Some(&cookie),
                "Wrong Current Password 2026!",
                NEW_PASSWORD,
            ),
        )
        .await;
        assert_invalid_current_password(&response);
    }
    let rows_before: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(id)
            .fetch_one(&pool)
            .await
            .expect("throttle rows before");
    assert_eq!(rows_before, 1);

    let changed = common::send(
        &app,
        common::change_password_request_from(
            common::ip(40),
            Some(&cookie),
            CURRENT_PASSWORD,
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(changed.status, StatusCode::NO_CONTENT);

    let rows_after: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(id)
            .fetch_one(&pool)
            .await
            .expect("throttle rows after");
    assert_eq!(rows_after, 0);
}
