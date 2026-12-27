use axum::{
    body::Body,
    http::{Method, Request, header::CONTENT_TYPE},
};
use serde_json::{Value, json};

use super::APP_ORIGIN;

pub fn note_payload(title: &str, body: &str) -> Value {
    json!({ "title": title, "body": body })
}

pub fn create_note_request(cookie: Option<&str>, payload: Value) -> Request<Body> {
    create_note_body_request(cookie, &payload.to_string())
}

pub fn create_note_body_request(cookie: Option<&str>, body: &str) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/notes")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    builder
        .body(Body::from(body.to_owned()))
        .expect("valid request")
}

pub fn list_notes_request(cookie: Option<&str>) -> Request<Body> {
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
        .header("origin", APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}
