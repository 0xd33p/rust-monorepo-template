use app_backend::product::ProductPermission;
use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header::CONTENT_TYPE},
};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{
        clear_roles, create_note_body_request, create_note_request, create_role,
        delete_note_request, list_notes_request, note_payload, product_permission, register_user,
        replace_roles,
    },
};

fn assert_forbidden(response: &common::TestResponse) {
    assert_eq!(response.status, StatusCode::FORBIDDEN);
    assert_eq!(response.json()["error"]["code"], "forbidden");
}

#[sqlx::test]
async fn guarded_product_route_checks_csrf_auth_permission_then_validation(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let member = register_user(&app, "order@example.com").await;

    let missing_csrf = Request::builder()
        .method(Method::POST)
        .uri("/api/notes")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .body(Body::from("{\"title\":"))
        .expect("valid request");
    let response = common::send(&app, missing_csrf).await;
    assert_eq!(response.status, StatusCode::FORBIDDEN);
    assert_eq!(response.json()["error"]["code"], "csrf_failed");

    let anonymous = common::send(&app, create_note_body_request(None, "{\"title\":")).await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);
    assert_eq!(anonymous.json()["error"]["code"], "unauthorized");

    clear_roles(&pool, member.id).await;
    let without_permission = common::send(
        &app,
        create_note_body_request(Some(&member.cookie), "{\"title\":"),
    )
    .await;
    assert_forbidden(&without_permission);

    let permitted = register_user(&app, "order-member@example.com").await;
    let malformed = common::send(
        &app,
        create_note_body_request(Some(&permitted.cookie), "{\"title\":"),
    )
    .await;
    assert_eq!(malformed.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed.json()["error"]["code"], "bad_request");
}

#[sqlx::test]
async fn users_without_a_role_are_forbidden_before_input_validation(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "no-role@example.com").await;
    clear_roles(&pool, user.id).await;

    assert_forbidden(&common::send(&app, list_notes_request(Some(&user.cookie))).await);
    assert_forbidden(
        &common::send(
            &app,
            create_note_request(Some(&user.cookie), note_payload("Title", "body")),
        )
        .await,
    );
    assert_forbidden(
        &common::send(
            &app,
            create_note_body_request(Some(&user.cookie), "{\"title\":"),
        )
        .await,
    );
    assert_forbidden(
        &common::send(
            &app,
            delete_note_request(Some(&user.cookie), &Uuid::new_v4().to_string()),
        )
        .await,
    );
    assert_forbidden(
        &common::send(&app, delete_note_request(Some(&user.cookie), "not-a-uuid")).await,
    );

    let note_count: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&pool)
        .await
        .expect("note count");
    assert_eq!(note_count, 0);
}

#[sqlx::test]
async fn csrf_rejection_precedes_the_permission_check(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "csrf-order@example.com").await;
    clear_roles(&pool, user.id).await;

    let request = Request::builder()
        .method(Method::POST)
        .uri("/api/notes")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("cookie", &user.cookie)
        .body(Body::from(
            json!({ "title": "Title", "body": "body" }).to_string(),
        ))
        .expect("valid request");

    let response = common::send(&app, request).await;
    assert_eq!(response.status, StatusCode::FORBIDDEN);
    assert_eq!(response.json()["error"]["code"], "csrf_failed");
}

#[sqlx::test]
async fn read_only_role_can_list_but_cannot_create_or_delete(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "reader@example.com").await;
    let reader = create_role(
        &pool,
        "Reader",
        &[product_permission(ProductPermission::NotesRead)],
    )
    .await;
    replace_roles(&pool, user.id, &[reader]).await;

    let list = common::send(&app, list_notes_request(Some(&user.cookie))).await;
    assert_eq!(list.status, StatusCode::OK);
    assert_eq!(list.json(), json!([]));

    assert_forbidden(
        &common::send(
            &app,
            create_note_request(Some(&user.cookie), note_payload("Title", "body")),
        )
        .await,
    );
    assert_forbidden(
        &common::send(
            &app,
            create_note_body_request(Some(&user.cookie), "{\"title\":"),
        )
        .await,
    );
    assert_forbidden(
        &common::send(
            &app,
            delete_note_request(Some(&user.cookie), &Uuid::new_v4().to_string()),
        )
        .await,
    );

    let note_count: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&pool)
        .await
        .expect("note count");
    assert_eq!(note_count, 0);
}

#[sqlx::test]
async fn multiple_roles_combine_their_permissions(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "combined@example.com").await;
    let reader = create_role(
        &pool,
        "Reader",
        &[product_permission(ProductPermission::NotesRead)],
    )
    .await;
    let writer = create_role(
        &pool,
        "Writer",
        &[
            product_permission(ProductPermission::NotesCreate),
            product_permission(ProductPermission::NotesDelete),
        ],
    )
    .await;
    replace_roles(&pool, user.id, &[reader, writer]).await;

    let list = common::send(&app, list_notes_request(Some(&user.cookie))).await;
    assert_eq!(list.status, StatusCode::OK);

    let created = common::send(
        &app,
        create_note_request(Some(&user.cookie), note_payload("Combined", "body")),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let note_id = created.json()["id"].as_str().expect("note id").to_owned();

    let deleted = common::send(&app, delete_note_request(Some(&user.cookie), &note_id)).await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);

    let listed = common::send(&app, list_notes_request(Some(&user.cookie))).await;
    assert_eq!(listed.status, StatusCode::OK);
    assert_eq!(listed.json(), json!([]));
}

#[sqlx::test]
async fn permission_and_role_revocation_take_effect_on_the_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "revoked@example.com").await;
    let role = create_role(
        &pool,
        "Editor",
        &[
            product_permission(ProductPermission::NotesRead),
            product_permission(ProductPermission::NotesCreate),
        ],
    )
    .await;
    replace_roles(&pool, user.id, &[role]).await;

    let before = common::send(&app, list_notes_request(Some(&user.cookie))).await;
    assert_eq!(before.status, StatusCode::OK);

    sqlx::query(
        "delete from role_permissions where role_id = $1 and permission_code = 'notes:read'",
    )
    .bind(role)
    .execute(&pool)
    .await
    .expect("revoke read permission");

    let after_permission_revoke = common::send(&app, list_notes_request(Some(&user.cookie))).await;
    assert_forbidden(&after_permission_revoke);

    let still_can_create = common::send(
        &app,
        create_note_request(Some(&user.cookie), note_payload("Still allowed", "body")),
    )
    .await;
    assert_eq!(still_can_create.status, StatusCode::CREATED);

    clear_roles(&pool, user.id).await;
    let after_assignment_revoke = common::send(
        &app,
        create_note_request(Some(&user.cookie), note_payload("Denied", "body")),
    )
    .await;
    assert_forbidden(&after_assignment_revoke);
}
