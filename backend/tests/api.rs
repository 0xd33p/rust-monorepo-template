mod common;

use axum::http::StatusCode;
use sqlx::PgPool;

#[sqlx::test]
async fn health_returns_ok_without_touching_the_database(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    pool.close().await;
    let response = common::send(&app, common::get("/api/health")).await;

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
