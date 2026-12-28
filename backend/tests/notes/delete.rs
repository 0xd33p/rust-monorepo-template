use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{NoteFixture, delete_note_request, list_notes_request, register},
};

#[sqlx::test]
async fn delete_note_requires_ownership_and_reports_foreign_notes_as_not_found(pool: PgPool) {
    let fixture = NoteFixture::new(pool, "deleter@example.com").await;
    let created = fixture.create("Delete me", "body").await;
    assert_eq!(created.status, StatusCode::CREATED);
    let note_id = created.json()["id"].as_str().expect("note id").to_owned();

    let (_, other_cookie) = register(&fixture.app, "intruder@example.com").await;
    let foreign = common::send(
        &fixture.app,
        delete_note_request(Some(&other_cookie), &note_id),
    )
    .await;
    assert_eq!(foreign.status, StatusCode::NOT_FOUND);
    assert_eq!(foreign.json()["error"]["code"], "not_found");
    let still_there: i64 = sqlx::query_scalar("select count(*) from notes where id = $1")
        .bind(Uuid::parse_str(&note_id).expect("valid UUID"))
        .fetch_one(&fixture.pool)
        .await
        .expect("note count");
    assert_eq!(still_there, 1);

    let missing_id = Uuid::new_v4().to_string();
    let missing = common::send(
        &fixture.app,
        delete_note_request(Some(&fixture.cookie), &missing_id),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    assert_eq!(missing.json()["error"]["code"], "not_found");

    let invalid = common::send(
        &fixture.app,
        delete_note_request(Some(&fixture.cookie), "not-a-uuid"),
    )
    .await;
    assert_eq!(invalid.status, StatusCode::BAD_REQUEST);
    assert_eq!(invalid.json()["error"]["code"], "bad_request");

    let deleted = common::send(
        &fixture.app,
        delete_note_request(Some(&fixture.cookie), &note_id),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    assert!(deleted.body.is_empty());

    let listed = common::send(&fixture.app, list_notes_request(Some(&fixture.cookie))).await;
    assert_eq!(listed.json(), json!([]));
    let note_count: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&fixture.pool)
        .await
        .expect("note count");
    assert_eq!(note_count, 0);
}
