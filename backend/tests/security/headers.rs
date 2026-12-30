use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use super::{common, registration_request};
use crate::common::security::{
    SECURITY_HEADERS, assert_header, assert_no_hsts, assert_security_headers,
};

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
