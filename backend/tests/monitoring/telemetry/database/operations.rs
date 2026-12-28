use app_backend::{features::monitoring::DatabaseOperation, product::ProductDatabaseOperation};
use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use super::{assert_operation_entry, metric_value, operation};
use crate::{
    common,
    telemetry::{register_admin, rendered_metrics},
};

#[sqlx::test]
async fn database_operations_record_feature_boundaries_without_sensitive_labels(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;
    let admin_email = "db-ops-admin@example.com";
    let password = "Database Operations Password 2026!";
    let user_email = "db-ops-user@example.com";
    let title = "Private database title 7f3a";
    let body_text = "Private database body 9b2c";

    let status = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(status.status, StatusCode::OK);
    let setup = common::send(
        &app,
        common::setup_api::admin_request(admin_email, password),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let admin_cookie = common::admin_login_cookie_with_password(&app, admin_email, password).await;

    let me = common::send(&app, common::me_request(Some(&admin_cookie))).await;
    assert_eq!(me.status, StatusCode::OK);

    let registered = common::send(&app, common::register_request(user_email, password)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let user_id = registered.json()["id"]
        .as_str()
        .expect("user id")
        .to_owned();
    let user_cookie = registered.session_cookie_pair();
    let duplicate = common::send(&app, common::register_request(user_email, password)).await;
    assert_eq!(duplicate.status, StatusCode::CONFLICT);
    assert_eq!(duplicate.json()["error"]["code"], "email_taken");

    let logout = common::send(&app, common::logout_request(Some(&user_cookie))).await;
    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    let login = common::send(&app, common::login_request(user_email, password)).await;
    assert_eq!(login.status, StatusCode::OK);
    let login_cookie = login.session_cookie_pair();
    let failed = common::send(
        &app,
        common::login_request(user_email, "wrong password 123456"),
    )
    .await;
    assert_eq!(failed.status, StatusCode::UNAUTHORIZED);

    let created = common::send(
        &app,
        common::notes::create_note_request(
            Some(&admin_cookie),
            common::notes::note_payload(title, body_text),
        ),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let note_id = created.json()["id"].as_str().expect("note id").to_owned();
    let listed = common::send(&app, common::notes::list_notes_request(Some(&admin_cookie))).await;
    assert_eq!(listed.status, StatusCode::OK);
    let deleted = common::send(
        &app,
        common::notes::delete_note_request(Some(&admin_cookie), &note_id),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);

    let permissions = common::send(
        &app,
        common::management_api::permissions_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(permissions.status, StatusCode::OK);
    let roles = common::send(
        &app,
        common::management_api::roles_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(roles.status, StatusCode::OK);
    let role_created = common::send(
        &app,
        common::management_api::create_role_request(
            Some(&admin_cookie),
            json!({ "name": "Database auditor", "permissions": ["notes:read"] }),
        ),
    )
    .await;
    assert_eq!(role_created.status, StatusCode::CREATED);
    let role_id = role_created.json()["id"]
        .as_str()
        .expect("role id")
        .to_owned();
    let duplicate_role = common::send(
        &app,
        common::management_api::create_role_request(
            Some(&admin_cookie),
            json!({ "name": "Database auditor", "permissions": ["notes:read"] }),
        ),
    )
    .await;
    assert_eq!(duplicate_role.status, StatusCode::CONFLICT);
    assert_eq!(duplicate_role.json()["error"]["code"], "role_name_taken");
    let role_updated = common::send(
        &app,
        common::management_api::update_role_request(
            Some(&admin_cookie),
            &role_id,
            json!({ "name": "Database auditor", "permissions": ["notes:read", "notes:update"] }),
        ),
    )
    .await;
    assert_eq!(role_updated.status, StatusCode::OK);
    let searched = common::send(
        &app,
        common::management_api::users_request(Some(&admin_cookie), "db-ops-user"),
    )
    .await;
    assert_eq!(searched.status, StatusCode::OK);
    let assigned = common::send(
        &app,
        common::management_api::replace_user_roles_request(
            Some(&admin_cookie),
            &user_id,
            &[&role_id],
        ),
    )
    .await;
    assert_eq!(assigned.status, StatusCode::OK);
    let unassigned = common::send(
        &app,
        common::management_api::replace_user_roles_request(Some(&admin_cookie), &user_id, &[]),
    )
    .await;
    assert_eq!(unassigned.status, StatusCode::OK);
    let delete_check = common::send(
        &app,
        common::management_api::delete_user_request(Some(&admin_cookie), &user_id),
    )
    .await;
    assert_eq!(delete_check.status, StatusCode::NOT_FOUND);
    let role_deleted = common::send(
        &app,
        common::management_api::delete_role_request(Some(&admin_cookie), &role_id),
    )
    .await;
    assert_eq!(role_deleted.status, StatusCode::NO_CONTENT);

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let operations = body["database"]["operations"]
        .as_array()
        .expect("database.operations array");
    assert!(!operations.is_empty());
    for entry in operations {
        assert_operation_entry(entry);
        let name = entry["operation"].as_str().expect("operation name");
        assert!(
            DatabaseOperation::ALL
                .iter()
                .any(|operation| operation.as_str() == name),
            "unexpected operation label {name}"
        );
    }
    let expected_operations = [
        "auth_user_lookup",
        "auth_session_lookup",
        "auth_throttle_check",
        "auth_throttle_clear",
        "auth_throttle_record",
        "auth_register",
        "setup_status",
        "setup_complete",
        "notes_list",
        "notes_create",
        "notes_delete",
        "rbac_permission_check",
        "rbac_effective_permissions",
        "rbac_permission_list",
        "rbac_role_list",
        "rbac_role_create",
        "rbac_role_update",
        "rbac_role_delete",
        "rbac_user_search",
        "rbac_user_roles_replace",
        "rbac_user_delete_check",
    ];
    for name in expected_operations {
        let entry = operation(&body, name);
        assert!(
            entry["requests"].as_u64().is_some_and(|count| count >= 1),
            "operation {name} should record requests: {entry}"
        );
        assert_eq!(entry["errors"], 0, "operation {name} errors: {entry}");
    }

    let metrics = rendered_metrics(&monitoring);
    for name in expected_operations {
        let count_prefix =
            format!("database_operation_duration_seconds_count{{operation=\"{name}\"}} ");
        assert!(
            metric_value(&metrics, &count_prefix) >= 1.0,
            "missing duration count for {name} in:\n{metrics}"
        );
        let error_prefix = format!("database_operation_errors_total{{operation=\"{name}\"}} ");
        assert_eq!(
            metric_value(&metrics, &error_prefix),
            0.0,
            "unexpected errors for {name} in:\n{metrics}"
        );
    }

    let overview_text = overview.text();
    let session_id = login_cookie
        .strip_prefix("session=")
        .expect("session cookie")
        .to_owned();
    for secret in [
        admin_email,
        user_email,
        password,
        title,
        body_text,
        note_id.as_str(),
        admin_cookie.as_str(),
        user_cookie.as_str(),
        login_cookie.as_str(),
        session_id.as_str(),
        "Database auditor",
    ] {
        assert!(
            !metrics.contains(secret),
            "sensitive value {secret:?} leaked into metrics:\n{metrics}"
        );
        assert!(
            !overview_text.contains(secret),
            "sensitive value {secret:?} leaked into overview:\n{overview_text}"
        );
    }
}

#[sqlx::test]
async fn product_operations_are_visible_before_any_use(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "db-ops-product@example.com").await;

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let metrics = rendered_metrics(&monitoring);

    for operation_kind in ProductDatabaseOperation::ALL {
        let name = operation_kind.as_str();
        let entry = operation(&body, name);
        assert_operation_entry(entry);
        assert_eq!(entry["requests"], 0, "operation {name}: {entry}");
        assert_eq!(entry["errors"], 0, "operation {name}: {entry}");

        let count_prefix =
            format!("database_operation_duration_seconds_count{{operation=\"{name}\"}} ");
        assert_eq!(
            metric_value(&metrics, &count_prefix),
            0.0,
            "unexpected duration for {name} in:\n{metrics}"
        );
        let error_prefix = format!("database_operation_errors_total{{operation=\"{name}\"}} ");
        assert_eq!(
            metric_value(&metrics, &error_prefix),
            0.0,
            "unexpected errors for {name} in:\n{metrics}"
        );
    }
}
