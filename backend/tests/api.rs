use axum::{body::Body, http::Request};
use http_body_util::BodyExt;
use notes_backend::{app::router, state::AppState};
use sqlx::PgPool;
use tower::ServiceExt;

async fn send(pool: PgPool, uri: &str) -> (u16, serde_json::Value) {
    let response = router(AppState { pool })
        .oneshot(
            Request::builder()
                .uri(uri)
                .body(Body::empty())
                .expect("valid request"),
        )
        .await
        .expect("app should respond");

    let status = response.status().as_u16();
    let bytes = response
        .into_body()
        .collect()
        .await
        .expect("body should collect")
        .to_bytes();
    let body = serde_json::from_slice(&bytes).expect("JSON body");
    (status, body)
}

#[sqlx::test]
async fn health_returns_ok_without_touching_the_database(pool: PgPool) {
    pool.close().await;
    let (status, body) = send(pool, "/api/health").await;

    assert_eq!(status, 200);
    assert_eq!(body, serde_json::json!({ "status": "ok" }));
}

#[sqlx::test]
async fn ready_returns_ok_when_database_is_available(pool: PgPool) {
    let (status, body) = send(pool, "/api/ready").await;

    assert_eq!(status, 200);
    assert_eq!(body, serde_json::json!({ "status": "ok" }));
}

#[sqlx::test]
async fn ready_returns_service_unavailable_when_database_check_fails(pool: PgPool) {
    pool.close().await;
    let (status, body) = send(pool, "/api/ready").await;

    assert_eq!(status, 503);
    assert_eq!(body["error"]["code"], "service_unavailable");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}

#[sqlx::test]
async fn unknown_api_route_returns_not_found_envelope(pool: PgPool) {
    pool.close().await;
    let (status, body) = send(pool, "/api/does-not-exist").await;

    assert_eq!(status, 404);
    assert_eq!(body["error"]["code"], "not_found");
    assert!(
        body["error"]["message"]
            .as_str()
            .is_some_and(|message| !message.is_empty())
    );
}
