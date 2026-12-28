use app_backend::product::ProductPermission;
use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        create_note_request, create_role, delete_note_request, list_notes_request, note_payload,
        product_permission, register_user, replace_roles,
    },
};

#[sqlx::test]
async fn all_note_permissions_still_keep_notes_owner_scoped(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let owner = register_user(&app, "note-owner@example.com").await;
    let other = register_user(&app, "note-other@example.com").await;
    let all_notes = create_role(
        &pool,
        "All notes",
        &[
            product_permission(ProductPermission::NotesCreate),
            product_permission(ProductPermission::NotesRead),
            product_permission(ProductPermission::NotesUpdate),
            product_permission(ProductPermission::NotesDelete),
        ],
    )
    .await;
    replace_roles(&pool, other.id, &[all_notes]).await;

    let owner_note = common::send(
        &app,
        create_note_request(Some(&owner.cookie), note_payload("Owner note", "body")),
    )
    .await;
    assert_eq!(owner_note.status, StatusCode::CREATED);
    let owner_note_id = owner_note.json()["id"]
        .as_str()
        .expect("note id")
        .to_owned();

    let other_list = common::send(&app, list_notes_request(Some(&other.cookie))).await;
    assert_eq!(other_list.status, StatusCode::OK);
    assert_eq!(other_list.json(), json!([]));

    let foreign_delete = common::send(
        &app,
        delete_note_request(Some(&other.cookie), &owner_note_id),
    )
    .await;
    assert_eq!(foreign_delete.status, StatusCode::NOT_FOUND);
    assert_eq!(foreign_delete.json()["error"]["code"], "not_found");

    let other_note = common::send(
        &app,
        create_note_request(Some(&other.cookie), note_payload("Other note", "body")),
    )
    .await;
    assert_eq!(other_note.status, StatusCode::CREATED);

    let other_list = common::send(&app, list_notes_request(Some(&other.cookie))).await;
    let other_notes = other_list.json();
    let other_notes = other_notes.as_array().expect("notes array");
    assert_eq!(other_notes.len(), 1);
    assert_eq!(other_notes[0]["title"], "Other note");

    let owner_list = common::send(&app, list_notes_request(Some(&owner.cookie))).await;
    let owner_notes = owner_list.json();
    let owner_notes = owner_notes.as_array().expect("notes array");
    assert_eq!(owner_notes.len(), 1);
    assert_eq!(owner_notes[0]["id"], owner_note_id);
}
