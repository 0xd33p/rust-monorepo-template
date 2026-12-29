mod common;

use axum::{body::Body, http::StatusCode};
use chrono::DateTime;
use sqlx::PgPool;
use uuid::Uuid;

fn contains_bytes(haystack: &[u8], needle: &[u8]) -> bool {
    haystack
        .windows(needle.len())
        .any(|window| window == needle)
}

fn has_cookie_attribute(cookie: &str, name: &str) -> bool {
    cookie
        .split(';')
        .skip(1)
        .any(|attribute| attribute.trim().eq_ignore_ascii_case(name))
}

#[sqlx::test]
async fn registration_returns_user_and_starts_server_side_session(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let password = "valid password 42";

    let response = common::send(
        &app,
        common::register_request("  Person@Example.COM  ", password),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let body = response.json();
    assert_eq!(body["email"], "person@example.com");
    let user_id = Uuid::parse_str(body["id"].as_str().expect("user id")).expect("valid UUID");
    DateTime::parse_from_rfc3339(body["created_at"].as_str().expect("created_at"))
        .expect("RFC 3339 timestamp");
    assert_eq!(body["email_verified"], false);
    assert_eq!(
        body.as_object()
            .expect("object")
            .keys()
            .cloned()
            .collect::<Vec<_>>(),
        vec!["created_at", "email", "email_verified", "id"]
    );
    assert!(!response.text().contains(password));

    let set_cookie = response.session_set_cookie();
    assert!(set_cookie.starts_with("session="));
    assert!(has_cookie_attribute(&set_cookie, "HttpOnly"));
    assert!(has_cookie_attribute(&set_cookie, "SameSite=Lax"));
    assert!(has_cookie_attribute(&set_cookie, "Path=/"));
    assert!(!has_cookie_attribute(&set_cookie, "Domain"));
    assert!(!has_cookie_attribute(&set_cookie, "Secure"));
    let cookie_pair = response.session_cookie_pair();
    let token = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(token.len() >= 20);

    let (email, password_hash): (String, String) =
        sqlx::query_as("select email, password_hash from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("stored user");
    assert_eq!(email, "person@example.com");
    assert!(password_hash.starts_with("$argon2id$v=19$m=19456,t=2,p=1$"));
    assert!(!password_hash.contains(password));

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 1);
    let session_data: Vec<u8> = sqlx::query_scalar("select data from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session record");
    assert!(!contains_bytes(&session_data, password.as_bytes()));
}

#[sqlx::test]
async fn secure_cookie_is_enabled_when_configured(pool: PgPool) {
    let app = common::setup_with(pool, true).await;

    let response = common::send(
        &app,
        common::register_request("secure@example.com", common::VALID_PASSWORD),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let set_cookie = response.session_set_cookie();
    assert!(has_cookie_attribute(&set_cookie, "Secure"));
    assert!(has_cookie_attribute(&set_cookie, "HttpOnly"));
    assert!(!has_cookie_attribute(&set_cookie, "Domain"));
}

#[sqlx::test]
async fn duplicate_normalized_email_returns_conflict(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let first = common::send(
        &app,
        common::register_request("user@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(first.status, StatusCode::CREATED);

    let duplicate = common::send(
        &app,
        common::register_request("  USER@example.com  ", common::VALID_PASSWORD),
    )
    .await;
    let body = duplicate.json();

    assert_eq!(duplicate.status, StatusCode::CONFLICT);
    assert_eq!(body["error"]["code"], "email_taken");
    assert_eq!(body["error"]["field"], "email");
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 1);
    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 1);
}

#[sqlx::test]
async fn email_must_be_valid_and_at_most_254_characters(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    for email in [
        "",
        "not-an-email",
        "@example.com",
        "user@",
        "two@@example.com",
        "a b@example.com",
    ] {
        let response = common::send(
            &app,
            common::register_request(email, common::VALID_PASSWORD),
        )
        .await;
        let body = response.json();
        assert_eq!(response.status, StatusCode::UNPROCESSABLE_ENTITY, "{email}");
        assert_eq!(body["error"]["code"], "validation_error");
        assert_eq!(body["error"]["field"], "email");
    }

    let email_254 = format!("{}@example.com", "a".repeat(242));
    assert_eq!(email_254.len(), 254);
    let accepted = common::send(
        &app,
        common::register_request(&email_254, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(accepted.status, StatusCode::CREATED);
    assert_eq!(accepted.json()["email"], email_254);

    let email_255 = format!("{}@example.com", "a".repeat(243));
    let rejected = common::send(
        &app,
        common::register_request(&email_255, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(rejected.json()["error"]["field"], "email");
}

#[sqlx::test]
async fn malformed_json_returns_bad_request_envelope(pool: PgPool) {
    let app = common::setup(pool).await;
    let request = axum::http::Request::builder()
        .method("POST")
        .uri("/api/auth/register")
        .header("content-type", "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("x-csrf", "1")
        .body(Body::from("{\"email\":"))
        .expect("valid request");

    let response = common::send(&app, request).await;
    let body = response.json();

    assert_eq!(response.status, StatusCode::BAD_REQUEST);
    assert_eq!(body["error"]["code"], "bad_request");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}
