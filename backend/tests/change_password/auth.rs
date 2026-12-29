use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        CURRENT_PASSWORD, NEW_PASSWORD, WEAK_PASSWORD, assert_invalid_current_password,
        assert_invalid_new_password, register_cookie, user_id,
    },
};

#[sqlx::test]
async fn change_requires_a_session_before_parsing_the_body(pool: PgPool) {
    let app = common::setup(pool).await;

    let anonymous = common::send(
        &app,
        common::change_password_request(None, CURRENT_PASSWORD, NEW_PASSWORD),
    )
    .await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);
    assert_eq!(anonymous.json()["error"]["code"], "unauthorized");
    assert!(anonymous.json()["error"].get("field").is_none());

    let malformed = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/password/change")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin")
        .body(Body::from("{\"current_password\":"))
        .expect("valid request");
    let rejected = common::send(&app, malformed).await;
    assert_eq!(rejected.status, StatusCode::UNAUTHORIZED);
    assert_eq!(rejected.json()["error"]["code"], "unauthorized");
}

#[sqlx::test]
async fn change_rejects_malformed_and_missing_fields_for_a_signed_in_user(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let cookie = register_cookie(&app, "change-malformed@example.com", CURRENT_PASSWORD).await;

    for body in [
        "{\"current_password\":".to_owned(),
        json!({ "current_password": CURRENT_PASSWORD }).to_string(),
        json!({ "new_password": NEW_PASSWORD }).to_string(),
    ] {
        let request = Request::builder()
            .method(Method::POST)
            .uri("/api/auth/password/change")
            .header(CONTENT_TYPE, "application/json")
            .header("origin", common::APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin")
            .header("cookie", &cookie)
            .body(Body::from(body))
            .expect("valid request");
        let response = common::send(&app, request).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
        assert_eq!(response.json()["error"]["code"], "bad_request");
    }
}

#[sqlx::test]
async fn change_enforces_csrf_and_per_ip_throttle(pool: PgPool) {
    let throttle = crate::support::throttle(100, std::time::Duration::from_secs(60));
    let limited_throttle = app_backend::config::ThrottleConfig {
        auth_ip_max_requests: 2,
        ..throttle
    };
    let app = common::setup_with_throttle(pool.clone(), limited_throttle).await;
    let cookie = register_cookie(&app, "change-csrf@example.com", CURRENT_PASSWORD).await;

    let missing_csrf = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/password/change")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("cookie", &cookie)
        .body(Body::from(
            json!({
                "current_password": CURRENT_PASSWORD,
                "new_password": NEW_PASSWORD
            })
            .to_string(),
        ))
        .expect("valid request");
    let rejected = common::send(&app, missing_csrf).await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");

    for _ in 0..2 {
        let allowed = common::send(
            &app,
            common::change_password_request_from(
                common::ip(5),
                Some(&cookie),
                "wrong current password 2026",
                NEW_PASSWORD,
            ),
        )
        .await;
        assert_invalid_current_password(&allowed);
    }
    let limited = common::send(
        &app,
        common::change_password_request_from(
            common::ip(5),
            Some(&cookie),
            "wrong current password 2026",
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_ip = common::send(
        &app,
        common::change_password_request_from(
            common::ip(6),
            Some(&cookie),
            CURRENT_PASSWORD,
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(other_ip.status, StatusCode::NO_CONTENT);
}

#[sqlx::test]
async fn change_rejects_wrong_current_password_without_changing_state(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "change-wrong-current@example.com";
    let cookie = register_cookie(&app, email, CURRENT_PASSWORD).await;
    let id = user_id(&pool, email).await;
    let old_hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password hash");
    crate::support::insert_reset_token(&pool, id).await;

    let response = common::send(
        &app,
        common::change_password_request(
            Some(&cookie),
            "Wrong Current Password 2026!",
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_invalid_current_password(&response);

    let hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password hash");
    assert_eq!(hash, old_hash);
    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password version");
    assert_eq!(version, 1);
    let token_count: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
            .bind(id)
            .fetch_one(&pool)
            .await
            .expect("reset token count");
    assert_eq!(token_count, 1);
    let (failures, locked): (i32, Option<chrono::DateTime<chrono::Utc>>) = sqlx::query_as(
        "select failed_attempts, locked_until from login_throttle where user_id = $1",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .expect("throttle row");
    assert_eq!(failures, 1);
    assert!(locked.is_none());

    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
}

#[sqlx::test]
async fn change_validates_new_password_policy_before_current_password_and_throttle(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "change-validation@example.com";
    let cookie = register_cookie(&app, email, CURRENT_PASSWORD).await;
    let id = user_id(&pool, email).await;
    let overlong = format!("{}Z9!", "n".repeat(126));

    for weak in [WEAK_PASSWORD, "passwordpassword", overlong.as_str()] {
        let response = common::send(
            &app,
            common::change_password_request(Some(&cookie), "wrong", weak),
        )
        .await;
        assert_invalid_new_password(&response);
    }

    let throttle_count: i64 =
        sqlx::query_scalar("select count(*) from login_throttle where user_id = $1")
            .bind(id)
            .fetch_one(&pool)
            .await
            .expect("throttle count");
    assert_eq!(throttle_count, 0);
    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password version");
    assert_eq!(version, 1);
}
