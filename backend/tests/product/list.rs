use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common,
    support::{NoteFixture, create_note_request, list_notes_request, register},
};

#[sqlx::test]
async fn list_notes_returns_only_the_owners_notes_newest_first(pool: PgPool) {
    let fixture = NoteFixture::new(pool, "owner@example.com").await;

    let empty = common::send(&fixture.app, list_notes_request(Some(&fixture.cookie))).await;
    assert_eq!(empty.status, StatusCode::OK);
    assert_eq!(empty.json(), json!([]));

    let older = fixture.create("Older", "first body").await;
    assert_eq!(older.status, StatusCode::CREATED);
    tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    let newer = fixture.create("Newer", "second body").await;
    assert_eq!(newer.status, StatusCode::CREATED);

    let listed = common::send(&fixture.app, list_notes_request(Some(&fixture.cookie))).await;
    assert_eq!(listed.status, StatusCode::OK);
    let notes = listed.json();
    let notes = notes.as_array().expect("notes array");
    assert_eq!(notes.len(), 2);
    assert_eq!(notes[0]["id"], newer.json()["id"]);
    assert_eq!(notes[0]["title"], "Newer");
    assert_eq!(notes[0]["body"], "second body");
    assert_eq!(notes[1]["id"], older.json()["id"]);
    assert_eq!(notes[1]["title"], "Older");

    let (_, other_cookie) = register(&fixture.app, "other@example.com").await;
    let other_empty = common::send(&fixture.app, list_notes_request(Some(&other_cookie))).await;
    assert_eq!(other_empty.status, StatusCode::OK);
    assert_eq!(other_empty.json(), json!([]));

    let other_created = common::send(
        &fixture.app,
        create_note_request(
            Some(&other_cookie),
            json!({ "title": "Their note", "body": "private" }),
        ),
    )
    .await;
    assert_eq!(other_created.status, StatusCode::CREATED);

    let owner_list = common::send(&fixture.app, list_notes_request(Some(&fixture.cookie))).await;
    assert_eq!(owner_list.json().as_array().expect("array").len(), 2);
    let other_list = common::send(&fixture.app, list_notes_request(Some(&other_cookie))).await;
    let other_notes = other_list.json();
    let other_notes = other_notes.as_array().expect("array");
    assert_eq!(other_notes.len(), 1);
    assert_eq!(other_notes[0]["title"], "Their note");
}
