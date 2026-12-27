use axum::{
    Router,
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub struct NoteFixture {
    pub app: Router,
    pub pool: PgPool,
    pub cookie: String,
}

impl NoteFixture {
    pub async fn new(pool: PgPool, email: &str) -> Self {
        let app = common::setup(pool.clone()).await;
        let (_, cookie) = register(&app, email).await;
        Self { app, pool, cookie }
    }

    pub async fn create(&self, title: &str, body: &str) -> common::TestResponse {
        common::send(
            &self.app,
            create_note_request(Some(&self.cookie), json!({ "title": title, "body": body })),
        )
        .await
    }
}

pub fn create_note_request(cookie: Option<&str>, payload: Value) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/notes")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    builder
        .body(Body::from(payload.to_string()))
        .expect("valid request")
}

pub fn notes_request(cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().method(Method::GET).uri("/api/notes");
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}

pub fn delete_note_request(cookie: Option<&str>, id: &str) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::DELETE)
        .uri(format!("/api/notes/{id}"))
        .header("origin", common::APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}

pub async fn register(app: &Router, email: &str) -> (Uuid, String) {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid user UUID");
    (user_id, response.session_cookie_pair())
}
