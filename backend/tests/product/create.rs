use axum::http::StatusCode;
use chrono::DateTime;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{NoteFixture, create_note_request, register},
};

#[sqlx::test]
async fn create_note_stores_it_for_the_signed_in_user_and_trims_the_title(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (user_id, cookie) = register(&app, "author@example.com").await;

    let response = common::send(
        &app,
        create_note_request(
            Some(&cookie),
            json!({
                "title": "  First note  ",
                "body": "Keep the body as typed\nwith two lines",
                "owner_id": Uuid::new_v4(),
            }),
        ),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let body = response.json();
    let note_id = Uuid::parse_str(body["id"].as_str().expect("note id")).expect("valid note UUID");
    assert_eq!(body["title"], "First note");
    assert_eq!(body["body"], "Keep the body as typed\nwith two lines");
    DateTime::parse_from_rfc3339(body["created_at"].as_str().expect("created_at"))
        .expect("RFC 3339 timestamp");
    assert_eq!(
        body.as_object()
            .expect("object")
            .keys()
            .cloned()
            .collect::<Vec<_>>(),
        vec!["body", "created_at", "id", "title"]
    );

    let (stored_title, stored_body, owner_id): (String, String, Uuid) =
        sqlx::query_as("select title, body, owner_id from notes where id = $1")
            .bind(note_id)
            .fetch_one(&pool)
            .await
            .expect("stored note");
    assert_eq!(stored_title, "First note");
    assert_eq!(stored_body, "Keep the body as typed\nwith two lines");
    assert_eq!(owner_id, user_id);
}

#[sqlx::test]
async fn create_note_enforces_title_and_body_limits_in_characters(pool: PgPool) {
    let fixture = NoteFixture::new(pool, "limits@example.com").await;

    let empty_title = fixture.create("   ", "body").await;
    assert_eq!(empty_title.status, StatusCode::UNPROCESSABLE_ENTITY);
    let body = empty_title.json();
    assert_eq!(body["error"]["code"], "validation_error");
    assert_eq!(body["error"]["field"], "title");

    let title_121 = "é".repeat(121);
    let too_long_title = fixture.create(&title_121, "body").await;
    assert_eq!(too_long_title.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(too_long_title.json()["error"]["field"], "title");

    let title_120 = "é".repeat(120);
    let long_title = fixture.create(&format!("  {title_120}  "), "body").await;
    assert_eq!(long_title.status, StatusCode::CREATED);
    assert_eq!(long_title.json()["title"], title_120);

    let body_10001 = "🙂".repeat(10_001);
    let too_long_body = fixture.create("Title", &body_10001).await;
    assert_eq!(too_long_body.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(too_long_body.json()["error"]["field"], "body");

    let body_10000 = "🙂".repeat(10_000);
    let long_body = fixture.create("Title", &body_10000).await;
    assert_eq!(long_body.status, StatusCode::CREATED);
    assert_eq!(long_body.json()["body"], body_10000);

    let empty_body = fixture.create("Title", "").await;
    assert_eq!(empty_body.status, StatusCode::CREATED);
    assert_eq!(empty_body.json()["body"], "");

    let note_count: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&fixture.pool)
        .await
        .expect("note count");
    assert_eq!(note_count, 3);
}
