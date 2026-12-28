mod common;

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use sqlx::PgPool;

fn get_with_cookie(uri: &str, cookie: &str) -> Request<Body> {
    Request::builder()
        .uri(uri)
        .header("cookie", cookie)
        .body(Body::empty())
        .expect("valid request")
}

async fn register_cookie(app: &Router) -> String {
    let response = common::send(
        app,
        common::register_request("api@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    response.session_cookie_pair()
}

#[sqlx::test]
async fn health_returns_ok_without_touching_the_database(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    pool.close().await;
    let response = common::send(&app, common::get("/api/health")).await;

    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.json(), serde_json::json!({ "status": "ok" }));
}

#[sqlx::test]
async fn health_ignores_session_cookie_when_database_is_unavailable(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let cookie = register_cookie(&app).await;
    pool.close().await;

    let response = common::send(&app, get_with_cookie("/api/health", &cookie)).await;

    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.json(), serde_json::json!({ "status": "ok" }));
}

#[sqlx::test]
async fn ready_returns_ok_when_database_is_available(pool: PgPool) {
    let app = common::setup(pool).await;
    let response = common::send(&app, common::get("/api/ready")).await;

    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.json(), serde_json::json!({ "status": "ok" }));
}

#[sqlx::test]
async fn ready_returns_service_unavailable_when_database_check_fails(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    pool.close().await;
    let response = common::send(&app, common::get("/api/ready")).await;
    let body = response.json();

    assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "service_unavailable");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}

#[sqlx::test]
async fn ready_returns_service_unavailable_envelope_with_session_cookie(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let cookie = register_cookie(&app).await;
    pool.close().await;

    let response = common::send(&app, get_with_cookie("/api/ready", &cookie)).await;
    let body = response.json();

    assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(body["error"]["code"], "service_unavailable");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}

#[sqlx::test]
async fn auth_layer_failure_returns_json_internal_error_envelope(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let cookie = register_cookie(&app).await;
    pool.close().await;

    let response = common::send(&app, common::me_request(Some(&cookie))).await;
    let body = response.json();
    let content_type = response
        .headers
        .get("content-type")
        .and_then(|value| value.to_str().ok());

    assert_eq!(response.status, StatusCode::INTERNAL_SERVER_ERROR);
    assert!(
        content_type.is_some_and(|value| value.starts_with("application/json")),
        "content-type was {content_type:?}"
    );
    assert_eq!(body["error"]["code"], "internal_error");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}

#[sqlx::test]
async fn unknown_api_route_returns_not_found_envelope(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    pool.close().await;
    let response = common::send(&app, common::get("/api/does-not-exist")).await;
    let body = response.json();

    assert_eq!(response.status, StatusCode::NOT_FOUND);
    assert_eq!(body["error"]["code"], "not_found");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}

#[sqlx::test]
async fn unsupported_method_returns_method_not_allowed_envelope(pool: PgPool) {
    let app = common::setup(pool).await;
    let response = common::send(&app, common::get("/api/auth/login")).await;
    let body = response.json();

    assert_eq!(response.status, StatusCode::METHOD_NOT_ALLOWED);
    assert_eq!(body["error"]["code"], "method_not_allowed");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}
