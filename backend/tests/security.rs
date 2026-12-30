mod common;
#[path = "security/headers.rs"]
mod headers;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::json;
use sqlx::PgPool;

fn registration_request(email: &str, headers: &[(&str, &str)]) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/register")
        .header(CONTENT_TYPE, "application/json");
    for &(name, value) in headers {
        builder = builder.header(name, value);
    }
    builder
        .body(Body::from(
            json!({ "email": email, "password": common::VALID_PASSWORD }).to_string(),
        ))
        .expect("valid request")
}

#[sqlx::test]
async fn unsafe_api_requires_the_csrf_header(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let missing = common::send(
        &app,
        registration_request(
            "missing@example.com",
            &[
                ("origin", common::APP_ORIGIN),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(missing.status, StatusCode::FORBIDDEN);
    assert_eq!(missing.json()["error"]["code"], "csrf_failed");

    let wrong = common::send(
        &app,
        registration_request(
            "wrong@example.com",
            &[
                ("origin", common::APP_ORIGIN),
                ("x-csrf", "0"),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(wrong.status, StatusCode::FORBIDDEN);
    assert_eq!(wrong.json()["error"]["code"], "csrf_failed");

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
}

#[sqlx::test]
async fn unsafe_api_requires_same_origin_or_referer(pool: PgPool) {
    let app = common::setup(pool).await;

    let missing = common::send(
        &app,
        registration_request("missing-origin@example.com", &[("x-csrf", "1")]),
    )
    .await;
    assert_eq!(missing.status, StatusCode::FORBIDDEN);
    assert_eq!(missing.json()["error"]["code"], "csrf_failed");

    let foreign_origin = common::send(
        &app,
        registration_request(
            "foreign@example.com",
            &[
                ("origin", "https://evil.example"),
                ("x-csrf", "1"),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(foreign_origin.status, StatusCode::FORBIDDEN);
    assert_eq!(foreign_origin.json()["error"]["code"], "csrf_failed");

    let foreign_referer = common::send(
        &app,
        registration_request(
            "referer@example.com",
            &[
                ("referer", "https://evil.example/page"),
                ("x-csrf", "1"),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(foreign_referer.status, StatusCode::FORBIDDEN);
    assert_eq!(foreign_referer.json()["error"]["code"], "csrf_failed");

    let same_origin_referer = common::send(
        &app,
        registration_request(
            "same-referer@example.com",
            &[
                ("referer", "http://localhost:5173/register"),
                ("x-csrf", "1"),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(same_origin_referer.status, StatusCode::CREATED);
}

#[sqlx::test]
async fn cross_site_fetch_site_is_rejected(pool: PgPool) {
    let app = common::setup(pool).await;

    for (email, fetch_site) in [
        ("cross@example.com", "cross-site"),
        ("same-site@example.com", "same-site"),
    ] {
        let response = common::send(
            &app,
            registration_request(
                email,
                &[
                    ("origin", common::APP_ORIGIN),
                    ("x-csrf", "1"),
                    ("sec-fetch-site", fetch_site),
                ],
            ),
        )
        .await;
        assert_eq!(response.status, StatusCode::FORBIDDEN);
        assert_eq!(response.json()["error"]["code"], "csrf_failed");
    }

    let allowed = common::send(
        &app,
        registration_request(
            "same-origin@example.com",
            &[
                ("origin", common::APP_ORIGIN),
                ("x-csrf", "1"),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(allowed.status, StatusCode::CREATED);
}

#[sqlx::test]
async fn logout_csrf_rejection_preserves_the_session(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let register = common::send(
        &app,
        common::register_request("logout-csrf@example.com", common::VALID_PASSWORD),
    )
    .await;
    let cookie = register.session_cookie_pair();

    let rejected = common::send(
        &app,
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/logout")
            .header("origin", common::APP_ORIGIN)
            .header("cookie", &cookie)
            .body(Body::empty())
            .expect("valid request"),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");

    let still_signed_in = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(still_signed_in.status, StatusCode::OK);

    let logout = common::send(&app, common::logout_request(Some(&cookie))).await;
    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 0);
}
