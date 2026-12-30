mod common;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::json;
use sqlx::PgPool;

const SECURITY_HEADERS: [(&str, &str); 4] = [
    ("x-content-type-options", "nosniff"),
    ("referrer-policy", "no-referrer"),
    ("x-frame-options", "DENY"),
    (
        "content-security-policy",
        "default-src 'none'; frame-ancestors 'none'",
    ),
];

fn assert_header(response: &common::TestResponse, name: &str, expected: &str) {
    let values: Vec<&str> = response
        .headers
        .get_all(name)
        .iter()
        .map(|value| value.to_str().expect("header value"))
        .collect();
    assert_eq!(values, vec![expected], "header {name}");
}

fn assert_no_hsts(response: &common::TestResponse) {
    assert!(
        response.headers.get("strict-transport-security").is_none(),
        "backend must not set Strict-Transport-Security"
    );
}

fn assert_security_headers(response: &common::TestResponse) {
    for (name, expected) in SECURITY_HEADERS {
        assert_header(response, name, expected);
    }
    assert_no_hsts(response);
}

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

#[sqlx::test]
async fn security_headers_apply_to_health_and_readiness(pool: PgPool) {
    let app = common::setup(pool).await;

    let health = common::send(&app, common::get("/api/health")).await;
    assert_eq!(health.status, StatusCode::OK);
    assert_eq!(health.json(), json!({ "status": "ok" }));
    assert_security_headers(&health);

    let ready = common::send(&app, common::get("/api/ready")).await;
    assert_eq!(ready.status, StatusCode::OK);
    assert_eq!(ready.json(), json!({ "status": "ok" }));
    assert_security_headers(&ready);
}

#[sqlx::test]
async fn security_headers_apply_to_success_and_protected_responses(pool: PgPool) {
    let app = common::setup(pool).await;

    let registered = common::send(
        &app,
        common::register_request("headers@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    assert_security_headers(&registered);
    let cookie = registered.session_cookie_pair();

    let signed_in = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(signed_in.status, StatusCode::OK);
    assert_eq!(signed_in.json()["email"], "headers@example.com");
    assert_security_headers(&signed_in);

    let anonymous = common::send(&app, common::me_request(None)).await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);
    assert_eq!(anonymous.json()["error"]["code"], "unauthorized");
    assert_security_headers(&anonymous);
}

#[sqlx::test]
async fn security_headers_apply_to_validation_errors(pool: PgPool) {
    let app = common::setup(pool).await;

    let invalid = common::send(
        &app,
        common::register_request("not-an-email", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(invalid.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(invalid.json()["error"]["code"], "validation_error");
    assert_security_headers(&invalid);
}

#[sqlx::test]
async fn security_headers_apply_to_not_found_and_method_not_allowed_fallbacks(pool: PgPool) {
    let app = common::setup(pool).await;

    let unknown_api = common::send(&app, common::get("/api/does-not-exist")).await;
    assert_eq!(unknown_api.status, StatusCode::NOT_FOUND);
    assert_eq!(unknown_api.json()["error"]["code"], "not_found");
    assert_security_headers(&unknown_api);

    let unknown_path = common::send(&app, common::get("/unknown")).await;
    assert_eq!(unknown_path.status, StatusCode::NOT_FOUND);
    assert_security_headers(&unknown_path);

    let unsupported = common::send(&app, common::get("/api/auth/login")).await;
    assert_eq!(unsupported.status, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(unsupported.json()["error"]["code"], "method_not_allowed");
    assert_security_headers(&unsupported);
}

#[sqlx::test]
async fn security_headers_apply_to_csrf_rejections(pool: PgPool) {
    let app = common::setup(pool).await;

    let rejected = common::send(
        &app,
        registration_request(
            "csrf-headers@example.com",
            &[
                ("origin", common::APP_ORIGIN),
                ("sec-fetch-site", "same-origin"),
            ],
        ),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "csrf_failed");
    assert_security_headers(&rejected);
}

#[tokio::test]
async fn handler_set_security_header_is_not_overwritten() {
    let app = axum::Router::new()
        .route(
            "/",
            axum::routing::get(|| async {
                (
                    [(
                        axum::http::HeaderName::from_static("x-frame-options"),
                        "SAMEORIGIN",
                    )],
                    "ok",
                )
            }),
        )
        .layer(axum::middleware::from_fn(app_backend::security::headers));
    let response = common::send(&app, common::get("/")).await;

    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.text(), "ok");
    assert_header(&response, "x-frame-options", "SAMEORIGIN");
    for (name, expected) in SECURITY_HEADERS {
        if name != "x-frame-options" {
            assert_header(&response, name, expected);
        }
    }
    assert_no_hsts(&response);
}
