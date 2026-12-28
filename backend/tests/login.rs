mod common;

use std::time::{Duration, Instant};

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::json;
use sqlx::PgPool;

async fn register_and_sign_out(app: &axum::Router, email: &str) -> common::TestResponse {
    let registered =
        common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();
    let logout = common::send(app, common::logout_request(Some(&cookie))).await;
    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    registered
}

#[sqlx::test]
async fn sign_in_returns_the_user_and_starts_a_session(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let registered = register_and_sign_out(&app, "signin@example.com").await;
    let user = registered.json();

    let login = common::send(
        &app,
        common::login_request("  SignIn@Example.COM  ", common::VALID_PASSWORD),
    )
    .await;

    assert_eq!(login.status, StatusCode::OK);
    assert_eq!(login.json(), user);
    assert!(!login.text().contains(common::VALID_PASSWORD));
    let cookie = login.session_cookie_pair();
    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    let mut expected = user;
    expected.as_object_mut().expect("user object").insert(
        "permissions".to_owned(),
        json!(common::database::role_permission_codes(&pool, "member").await),
    );
    assert_eq!(me.json(), expected);

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 1);
}

#[sqlx::test]
async fn sign_in_uses_the_same_generic_failure_for_unknown_email_and_wrong_password(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    register_and_sign_out(&app, "generic@example.com").await;

    let started = Instant::now();
    let unknown = common::send(
        &app,
        common::login_request("nobody@example.com", common::VALID_PASSWORD),
    )
    .await;
    let unknown_elapsed = started.elapsed();

    let started = Instant::now();
    let wrong = common::send(
        &app,
        common::login_request("generic@example.com", "wrong password 123"),
    )
    .await;
    let wrong_elapsed = started.elapsed();

    assert_eq!(unknown.status, StatusCode::UNAUTHORIZED);
    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    let unknown_body = unknown.json();
    let wrong_body = wrong.json();
    assert_eq!(unknown_body["error"]["code"], "invalid_credentials");
    assert_eq!(wrong_body["error"]["code"], "invalid_credentials");
    assert_eq!(unknown_body, wrong_body);
    assert!(unknown_body["error"].get("field").is_none());
    assert!(unknown.set_cookies().is_empty());
    assert!(wrong.set_cookies().is_empty());
    assert!(
        unknown_elapsed >= Duration::from_millis(5),
        "unknown email verification should still hash, took {unknown_elapsed:?}"
    );
    assert!(
        wrong_elapsed >= Duration::from_millis(5),
        "wrong password verification should hash, took {wrong_elapsed:?}"
    );

    let invalid_email = common::send(
        &app,
        common::login_request("not-an-email", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(invalid_email.status, StatusCode::UNAUTHORIZED);
    assert_eq!(invalid_email.json(), unknown_body);

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 0);
}

#[sqlx::test]
async fn successful_sign_in_rotates_the_session_identifier(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let registered = common::send(
        &app,
        common::register_request("rotate@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let previous_cookie = registered.session_cookie_pair();

    let login = common::send(
        &app,
        common::login_request_with_cookie(
            "rotate@example.com",
            common::VALID_PASSWORD,
            Some(&previous_cookie),
        ),
    )
    .await;

    assert_eq!(login.status, StatusCode::OK);
    let rotated_cookie = login.session_cookie_pair();
    assert_ne!(rotated_cookie, previous_cookie);

    let previous = common::send(&app, common::me_request(Some(&previous_cookie))).await;
    assert_eq!(previous.status, StatusCode::UNAUTHORIZED);
    assert_eq!(previous.json()["error"]["code"], "unauthorized");

    let rotated = common::send(&app, common::me_request(Some(&rotated_cookie))).await;
    assert_eq!(rotated.status, StatusCode::OK);

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 1);
}

#[sqlx::test]
async fn concurrent_sessions_remain_valid_and_sign_out_ends_only_the_current_one(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let first_registration = common::send(
        &app,
        common::register_request("concurrent@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(first_registration.status, StatusCode::CREATED);
    let first_cookie = first_registration.session_cookie_pair();

    let second_login = common::send(
        &app,
        common::login_request("concurrent@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(second_login.status, StatusCode::OK);
    let second_cookie = second_login.session_cookie_pair();
    assert_ne!(first_cookie, second_cookie);

    for cookie in [&first_cookie, &second_cookie] {
        let me = common::send(&app, common::me_request(Some(cookie))).await;
        assert_eq!(me.status, StatusCode::OK);
    }

    let first_logout = common::send(&app, common::logout_request(Some(&first_cookie))).await;
    assert_eq!(first_logout.status, StatusCode::NO_CONTENT);

    let first_after = common::send(&app, common::me_request(Some(&first_cookie))).await;
    assert_eq!(first_after.status, StatusCode::UNAUTHORIZED);
    let second_after = common::send(&app, common::me_request(Some(&second_cookie))).await;
    assert_eq!(second_after.status, StatusCode::OK);

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 1);

    let second_logout = common::send(&app, common::logout_request(Some(&second_cookie))).await;
    assert_eq!(second_logout.status, StatusCode::NO_CONTENT);
    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 0);
}

#[sqlx::test]
async fn sign_in_rejects_malformed_json_and_missing_csrf(pool: PgPool) {
    let app = common::setup(pool).await;

    let malformed = common::send(
        &app,
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/login")
            .header(CONTENT_TYPE, "application/json")
            .header("origin", common::APP_ORIGIN)
            .header("x-csrf", "1")
            .body(Body::from("{\"email\":"))
            .expect("valid request"),
    )
    .await;
    assert_eq!(malformed.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed.json()["error"]["code"], "bad_request");

    let missing_csrf = common::send(
        &app,
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/login")
            .header(CONTENT_TYPE, "application/json")
            .header("origin", common::APP_ORIGIN)
            .body(Body::from(
                serde_json::json!({
                    "email": "csrf@example.com",
                    "password": common::VALID_PASSWORD,
                })
                .to_string(),
            ))
            .expect("valid request"),
    )
    .await;
    assert_eq!(missing_csrf.status, StatusCode::FORBIDDEN);
    assert_eq!(missing_csrf.json()["error"]["code"], "csrf_failed");
}
