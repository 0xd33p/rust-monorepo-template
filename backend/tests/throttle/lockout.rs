use std::time::Duration;

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{common, support};

#[sqlx::test]
async fn failed_sign_ins_lock_user_temporarily_across_restarts(pool: PgPool) {
    let config = support::throttle(100, Duration::from_secs(60), 3, Duration::from_millis(500));
    let app = common::setup_with_throttle(pool.clone(), config.clone()).await;
    support::register_and_sign_out(&app, common::ip(1), "lockout@example.com").await;

    for index in 0..3u8 {
        let response = common::send(
            &app,
            common::login_request_from(
                common::ip(10 + index),
                "lockout@example.com",
                "wrong password 123",
            ),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNAUTHORIZED);
        assert_eq!(response.json()["error"]["code"], "invalid_credentials");
    }

    let user_id: Uuid = sqlx::query_scalar("select id from users where email = $1")
        .bind("lockout@example.com")
        .fetch_one(&pool)
        .await
        .expect("user id");
    let (failed_attempts, locked_until): (i32, Option<DateTime<Utc>>) = sqlx::query_as(
        "select failed_attempts, locked_until from login_throttle where user_id = $1",
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .expect("persisted lockout state");
    assert_eq!(failed_attempts, 3);
    assert!(locked_until.is_some());

    let restarted = common::setup_with_throttle(pool.clone(), config).await;

    let correct_while_locked = common::send(
        &restarted,
        common::login_request_from(
            common::ip(20),
            "lockout@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(correct_while_locked.status, StatusCode::TOO_MANY_REQUESTS);
    let locked_body = correct_while_locked.json();
    assert_eq!(locked_body["error"]["code"], "rate_limited");
    assert!(locked_body["error"].get("field").is_none());
    assert!(
        locked_body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
    assert!(correct_while_locked.set_cookies().is_empty());

    let wrong_while_locked = common::send(
        &restarted,
        common::login_request_from(common::ip(21), "lockout@example.com", "wrong password 123"),
    )
    .await;
    assert_eq!(wrong_while_locked.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(wrong_while_locked.json(), locked_body);

    tokio::time::sleep(Duration::from_millis(600)).await;

    let recovered = common::send(
        &restarted,
        common::login_request_from(
            common::ip(22),
            "lockout@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(recovered.status, StatusCode::OK);

    let throttle_rows: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("throttle rows");
    assert_eq!(throttle_rows, 0);
}

#[sqlx::test]
async fn successful_sign_in_resets_consecutive_failures(pool: PgPool) {
    let config = support::throttle(100, Duration::from_secs(60), 3, Duration::from_secs(60));
    let app = common::setup_with_throttle(pool.clone(), config).await;
    support::register_and_sign_out(&app, common::ip(1), "reset@example.com").await;

    for index in 0..2u8 {
        let response = common::send(
            &app,
            common::login_request_from(
                common::ip(10 + index),
                "reset@example.com",
                "wrong password 123",
            ),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNAUTHORIZED);
    }

    let success = common::send(
        &app,
        common::login_request_from(common::ip(20), "reset@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(success.status, StatusCode::OK);

    let user_id: Uuid = sqlx::query_scalar("select id from users where email = $1")
        .bind("reset@example.com")
        .fetch_one(&pool)
        .await
        .expect("user id");
    let throttle_rows: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("throttle rows");
    assert_eq!(throttle_rows, 0);

    for index in 0..2u8 {
        let response = common::send(
            &app,
            common::login_request_from(
                common::ip(30 + index),
                "reset@example.com",
                "wrong password 123",
            ),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNAUTHORIZED);
        assert_eq!(response.json()["error"]["code"], "invalid_credentials");
    }

    let still_allowed = common::send(
        &app,
        common::login_request_from(common::ip(40), "reset@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(still_allowed.status, StatusCode::OK);
}

#[sqlx::test]
async fn lockout_for_one_user_does_not_block_another_user(pool: PgPool) {
    let config = support::throttle(100, Duration::from_secs(60), 2, Duration::from_secs(60));
    let app = common::setup_with_throttle(pool.clone(), config).await;
    support::register_and_sign_out(&app, common::ip(1), "locked@example.com").await;
    support::register_and_sign_out(&app, common::ip(2), "free@example.com").await;

    for index in 0..2u8 {
        let response = common::send(
            &app,
            common::login_request_from(
                common::ip(10 + index),
                "locked@example.com",
                "wrong password 123",
            ),
        )
        .await;
        assert_eq!(response.status, StatusCode::UNAUTHORIZED);
    }

    let locked = common::send(
        &app,
        common::login_request_from(common::ip(20), "locked@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(locked.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(locked.json()["error"]["code"], "rate_limited");

    let other_user = common::send(
        &app,
        common::login_request_from(common::ip(21), "free@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(other_user.status, StatusCode::OK);
}
