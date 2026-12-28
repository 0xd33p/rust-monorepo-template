export const featureTestSource = `use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

#[sqlx::test]
async fn product_route_requires_its_permission_and_grants_members(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let anonymous = common::send(
        &app,
        Request::builder()
            .method(Method::GET)
            .uri("/api/projects")
            .body(Body::empty())
            .expect("request"),
    )
    .await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);

    let registered = common::send(
        &app,
        common::register_request("projects-member@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();
    let authorized = common::send(
        &app,
        Request::builder()
            .method(Method::GET)
            .uri("/api/projects")
            .header("cookie", cookie)
            .body(Body::empty())
            .expect("request"),
    )
    .await;
    assert_eq!(authorized.status, StatusCode::OK);
    assert_eq!(authorized.json()["projects"], json!([]));

    let viewer = common::send(
        &app,
        common::register_request("projects-viewer@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(viewer.status, StatusCode::CREATED);
    let viewer_id =
        Uuid::parse_str(viewer.json()["id"].as_str().expect("viewer id")).expect("viewer UUID");
    let viewer_cookie = viewer.session_cookie_pair();
    sqlx::query("delete from user_roles where user_id = $1")
        .bind(viewer_id)
        .execute(&pool)
        .await
        .expect("remove viewer roles");
    let forbidden = common::send(
        &app,
        Request::builder()
            .method(Method::GET)
            .uri("/api/projects")
            .header("cookie", viewer_cookie)
            .body(Body::empty())
            .expect("request"),
    )
    .await;
    assert_eq!(forbidden.status, StatusCode::FORBIDDEN);
    assert_eq!(forbidden.json()["error"]["code"], "forbidden");
}
`
