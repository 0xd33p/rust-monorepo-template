use axum::http::StatusCode;
use chrono::DateTime;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common::{self, management_api},
    support::register_admin,
};

use super::role_by_name;

#[sqlx::test]
async fn lists_permission_catalogue_and_builtin_roles_with_their_permissions(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "catalogue-admin@example.com").await;

    let permissions = common::send(
        &app,
        management_api::permissions_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(permissions.status, StatusCode::OK);
    let catalogue = permissions.json();
    let codes: Vec<&str> = catalogue
        .as_array()
        .expect("permissions array")
        .iter()
        .map(|permission| permission["code"].as_str().expect("code"))
        .collect();
    assert_eq!(
        codes,
        vec![
            "notes:create",
            "notes:delete",
            "notes:read",
            "notes:update",
            "roles:manage"
        ]
    );
    for permission in catalogue.as_array().expect("permissions array") {
        assert!(
            permission["description"]
                .as_str()
                .is_some_and(|value| !value.is_empty())
        );
    }

    let roles = common::send(&app, management_api::roles_request(Some(&admin.cookie))).await;
    assert_eq!(roles.status, StatusCode::OK);
    let body = roles.json();
    let admin_role = role_by_name(&body, "Admin");
    assert_eq!(admin_role["key"], "admin");
    assert_eq!(
        admin_role["permissions"],
        json!([
            "notes:create",
            "notes:delete",
            "notes:read",
            "notes:update",
            "roles:manage"
        ])
    );
    let member_role = role_by_name(&body, "Member");
    assert_eq!(member_role["key"], "member");
    assert_eq!(
        member_role["permissions"],
        json!(["notes:create", "notes:delete", "notes:read", "notes:update"])
    );
}

#[sqlx::test]
async fn creates_updates_and_deletes_a_custom_role(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "roles-admin@example.com").await;

    let created = common::send(
        &app,
        management_api::create_role_request(
            Some(&admin.cookie),
            json!({
                "name": "  Note editor  ",
                "permissions": ["notes:read", "notes:update", "notes:read"]
            }),
        ),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let role = created.json();
    assert_eq!(role["name"], "Note editor");
    assert_eq!(role["key"], serde_json::Value::Null);
    assert_eq!(role["permissions"], json!(["notes:read", "notes:update"]));
    let role_id = Uuid::parse_str(role["id"].as_str().expect("role id")).expect("role UUID");
    DateTime::parse_from_rfc3339(role["created_at"].as_str().expect("created_at"))
        .expect("RFC 3339 timestamp");

    let updated = common::send(
        &app,
        management_api::update_role_request(
            Some(&admin.cookie),
            &role_id.to_string(),
            json!({
                "name": "  Note publisher ",
                "permissions": ["notes:create", "notes:delete"]
            }),
        ),
    )
    .await;
    assert_eq!(updated.status, StatusCode::OK);
    let updated_role = updated.json();
    assert_eq!(updated_role["id"], role_id.to_string());
    assert_eq!(updated_role["name"], "Note publisher");
    assert_eq!(
        updated_role["permissions"],
        json!(["notes:create", "notes:delete"])
    );

    let listed = common::send(&app, management_api::roles_request(Some(&admin.cookie))).await;
    assert_eq!(
        role_by_name(&listed.json(), "Note publisher")["permissions"],
        json!(["notes:create", "notes:delete"])
    );

    let deleted = common::send(
        &app,
        management_api::delete_role_request(Some(&admin.cookie), &role_id.to_string()),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);

    let after = common::send(&app, management_api::roles_request(Some(&admin.cookie))).await;
    let after_body = after.json();
    let names: Vec<&str> = after_body
        .as_array()
        .expect("roles array")
        .iter()
        .map(|role| role["name"].as_str().expect("name"))
        .collect();
    assert_eq!(names, vec!["Admin", "Member"]);
}
