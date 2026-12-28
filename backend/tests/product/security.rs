use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{NoteFixture, create_note_request, delete_note_request, list_notes_request},
};

#[sqlx::test]
async fn notes_require_authentication_before_lookup_or_input_validation(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let note_id = Uuid::new_v4().to_string();

    let list = common::send(&app, list_notes_request(None)).await;
    assert_eq!(list.status, StatusCode::UNAUTHORIZED);
    assert_eq!(list.json()["error"]["code"], "unauthorized");

    let create = common::send(
        &app,
        create_note_request(None, json!({ "title": "Hidden", "body": "body" })),
    )
    .await;
    assert_eq!(create.status, StatusCode::UNAUTHORIZED);
    assert_eq!(create.json()["error"]["code"], "unauthorized");

    let malformed = common::send(
        &app,
        Request::builder()
            .method(Method::POST)
            .uri("/api/notes")
            .header(CONTENT_TYPE, "application/json")
            .header("origin", common::APP_ORIGIN)
            .header("x-csrf", "1")
            .body(Body::from("{\"title\":"))
            .expect("valid request"),
    )
    .await;
    assert_eq!(malformed.status, StatusCode::UNAUTHORIZED);
    assert_eq!(malformed.json()["error"]["code"], "unauthorized");

    let delete = common::send(&app, delete_note_request(None, &note_id)).await;
    assert_eq!(delete.status, StatusCode::UNAUTHORIZED);
    assert_eq!(delete.json()["error"]["code"], "unauthorized");

    let invalid_uuid = common::send(&app, delete_note_request(None, "not-a-uuid")).await;
    assert_eq!(invalid_uuid.status, StatusCode::UNAUTHORIZED);
    assert_eq!(invalid_uuid.json()["error"]["code"], "unauthorized");

    let note_count: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&pool)
        .await
        .expect("note count");
    assert_eq!(note_count, 0);
}

#[sqlx::test]
async fn notes_unsafe_methods_require_csrf_and_reject_foreign_origins(pool: PgPool) {
    let fixture = NoteFixture::new(pool, "csrf-notes@example.com").await;
    let created = fixture.create("Protected", "body").await;
    assert_eq!(created.status, StatusCode::CREATED);
    let note_id = created.json()["id"].as_str().expect("note id").to_owned();

    let missing_create_csrf = common::send(
        &fixture.app,
        Request::builder()
            .method(Method::POST)
            .uri("/api/notes")
            .header(CONTENT_TYPE, "application/json")
            .header("origin", common::APP_ORIGIN)
            .header("cookie", &fixture.cookie)
            .body(Body::from(
                json!({ "title": "Forged", "body": "body" }).to_string(),
            ))
            .expect("valid request"),
    )
    .await;
    assert_eq!(missing_create_csrf.status, StatusCode::FORBIDDEN);
    assert_eq!(missing_create_csrf.json()["error"]["code"], "csrf_failed");

    let missing_delete_csrf = common::send(
        &fixture.app,
        Request::builder()
            .method(Method::DELETE)
            .uri(format!("/api/notes/{note_id}"))
            .header("origin", common::APP_ORIGIN)
            .header("cookie", &fixture.cookie)
            .body(Body::empty())
            .expect("valid request"),
    )
    .await;
    assert_eq!(missing_delete_csrf.status, StatusCode::FORBIDDEN);
    assert_eq!(missing_delete_csrf.json()["error"]["code"], "csrf_failed");

    let foreign_delete = common::send(
        &fixture.app,
        Request::builder()
            .method(Method::DELETE)
            .uri(format!("/api/notes/{note_id}"))
            .header("origin", "https://evil.example")
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin")
            .header("cookie", &fixture.cookie)
            .body(Body::empty())
            .expect("valid request"),
    )
    .await;
    assert_eq!(foreign_delete.status, StatusCode::FORBIDDEN);
    assert_eq!(foreign_delete.json()["error"]["code"], "csrf_failed");

    let listed = common::send(&fixture.app, list_notes_request(Some(&fixture.cookie))).await;
    assert_eq!(listed.json().as_array().expect("array").len(), 1);
}

#[sqlx::test]
async fn notes_reject_malformed_input_with_the_bad_request_envelope(pool: PgPool) {
    let fixture = NoteFixture::new(pool, "malformed@example.com").await;

    for body in [
        "{\"title\":",
        "{}",
        "{\"title\":\"Title\"}",
        "{\"title\":1,\"body\":\"body\"}",
    ] {
        let response = common::send(
            &fixture.app,
            Request::builder()
                .method(Method::POST)
                .uri("/api/notes")
                .header(CONTENT_TYPE, "application/json")
                .header("origin", common::APP_ORIGIN)
                .header("x-csrf", "1")
                .header("sec-fetch-site", "same-origin")
                .header("cookie", &fixture.cookie)
                .body(Body::from(body))
                .expect("valid request"),
        )
        .await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST, "{body}");
        assert_eq!(response.json()["error"]["code"], "bad_request", "{body}");
    }

    let note_count: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&fixture.pool)
        .await
        .expect("note count");
    assert_eq!(note_count, 0);
}
