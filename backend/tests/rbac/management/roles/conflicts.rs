use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common::{self, management_api},
    support::{assign_role, register_admin, register_user, role_id_by_key},
};

#[sqlx::test]
async fn rejects_invalid_role_inputs_and_conflicts_with_the_shared_envelope(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "validation-admin@example.com").await;

    for (payload, code, field) in [
        (
            json!({"name": "   ", "permissions": []}),
            StatusCode::UNPROCESSABLE_ENTITY,
            "name",
        ),
        (
            json!({"name": "a".repeat(65), "permissions": []}),
            StatusCode::UNPROCESSABLE_ENTITY,
            "name",
        ),
        (
            json!({"name": "Valid", "permissions": ["notes:read", "unknown:code"]}),
            StatusCode::UNPROCESSABLE_ENTITY,
            "permissions",
        ),
    ] {
        let response = common::send(
            &app,
            management_api::create_role_request(Some(&admin.cookie), payload),
        )
        .await;
        assert_eq!(response.status, code);
        let body = response.json();
        assert_eq!(body["error"]["code"], "validation_error");
        assert_eq!(body["error"]["field"], field);
    }

    let malformed = common::send(
        &app,
        management_api::create_role_body_request(Some(&admin.cookie), "{"),
    )
    .await;
    assert_eq!(malformed.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed.json()["error"]["code"], "bad_request");

    let created = common::send(
        &app,
        management_api::create_role_request(
            Some(&admin.cookie),
            json!({"name": "Auditor", "permissions": ["notes:read"]}),
        ),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let role_id = created.json()["id"].as_str().expect("role id").to_owned();

    let duplicate = common::send(
        &app,
        management_api::create_role_request(
            Some(&admin.cookie),
            json!({"name": " auditor ", "permissions": []}),
        ),
    )
    .await;
    assert_eq!(duplicate.status, StatusCode::CONFLICT);
    assert_eq!(duplicate.json()["error"]["code"], "role_name_taken");
    assert_eq!(duplicate.json()["error"]["field"], "name");

    let rename_conflict = common::send(
        &app,
        management_api::update_role_request(
            Some(&admin.cookie),
            &role_id,
            json!({"name": "MEMBER", "permissions": []}),
        ),
    )
    .await;
    assert_eq!(rename_conflict.status, StatusCode::CONFLICT);
    assert_eq!(rename_conflict.json()["error"]["code"], "role_name_taken");

    let missing = common::send(
        &app,
        management_api::update_role_request(
            Some(&admin.cookie),
            &Uuid::new_v4().to_string(),
            json!({"name": "Missing", "permissions": []}),
        ),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    assert_eq!(missing.json()["error"]["code"], "not_found");

    let missing_delete = common::send(
        &app,
        management_api::delete_role_request(Some(&admin.cookie), &Uuid::new_v4().to_string()),
    )
    .await;
    assert_eq!(missing_delete.status, StatusCode::NOT_FOUND);

    let invalid_id = common::send(
        &app,
        management_api::update_role_request(
            Some(&admin.cookie),
            "not-a-uuid",
            json!({"name": "Missing", "permissions": []}),
        ),
    )
    .await;
    assert_eq!(invalid_id.status, StatusCode::BAD_REQUEST);
    assert_eq!(invalid_id.json()["error"]["code"], "bad_request");
}

#[sqlx::test]
async fn builtin_roles_are_immutable_and_assigned_roles_cannot_be_deleted(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "protect-admin@example.com").await;

    for key in ["admin", "member"] {
        let role_id = role_id_by_key(&pool, key).await.to_string();
        let update = common::send(
            &app,
            management_api::update_role_request(
                Some(&admin.cookie),
                &role_id,
                json!({"name": "Changed", "permissions": []}),
            ),
        )
        .await;
        assert_eq!(update.status, StatusCode::CONFLICT, "{key} update");
        assert_eq!(update.json()["error"]["code"], "builtin_role_immutable");

        let delete = common::send(
            &app,
            management_api::delete_role_request(Some(&admin.cookie), &role_id),
        )
        .await;
        assert_eq!(delete.status, StatusCode::CONFLICT, "{key} delete");
        assert_eq!(delete.json()["error"]["code"], "builtin_role_immutable");
    }

    let created = common::send(
        &app,
        management_api::create_role_request(
            Some(&admin.cookie),
            json!({"name": "Assigned", "permissions": ["notes:read"]}),
        ),
    )
    .await;
    let role_id = Uuid::parse_str(created.json()["id"].as_str().expect("role id")).expect("UUID");
    let member = register_user(&app, "assigned-role-user@example.com").await;
    assign_role(&pool, member.id, role_id).await;

    let delete = common::send(
        &app,
        management_api::delete_role_request(Some(&admin.cookie), &role_id.to_string()),
    )
    .await;
    assert_eq!(delete.status, StatusCode::CONFLICT);
    assert_eq!(delete.json()["error"]["code"], "role_in_use");
}
