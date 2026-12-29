use app_backend::features::rbac::{Permission, TemplatePermission};
use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common::{self, management_api},
    support::{
        clear_roles, create_role, member_permission_codes, register_admin, register_user,
        replace_roles,
    },
};

fn assert_error(response: &common::TestResponse, status: StatusCode, code: &str) {
    assert_eq!(response.status, status);
    assert_eq!(response.json()["error"]["code"], code);
}

#[sqlx::test]
async fn me_includes_sorted_effective_permission_codes(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "permissions-me@example.com").await;

    let member = common::send(&app, common::me_request(Some(&user.cookie))).await;
    assert_eq!(member.status, StatusCode::OK);
    let body = member.json();
    assert_eq!(body["email"], "permissions-me@example.com");
    assert_eq!(
        body["permissions"],
        json!(member_permission_codes(&pool).await)
    );
    assert_eq!(body["email_verified"], false);
    assert_eq!(
        body.as_object()
            .expect("object")
            .keys()
            .cloned()
            .collect::<Vec<_>>(),
        vec!["created_at", "email", "email_verified", "id", "permissions"]
    );

    let reader = create_role(
        &pool,
        "Reader",
        &[Permission::Template(TemplatePermission::MonitoringRead)],
    )
    .await;
    let writer = create_role(
        &pool,
        "Writer",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;
    replace_roles(&pool, user.id, &[reader, writer]).await;
    let combined = common::send(&app, common::me_request(Some(&user.cookie))).await;
    assert_eq!(
        combined.json()["permissions"],
        json!(["monitoring:read", "roles:manage"])
    );

    clear_roles(&pool, user.id).await;
    let none = common::send(&app, common::me_request(Some(&user.cookie))).await;
    assert_eq!(none.json()["permissions"], json!([]));
}

#[sqlx::test]
async fn management_endpoints_require_a_session(pool: PgPool) {
    let app = common::setup(pool).await;
    let payload = management_api::role_payload("Custom", &["monitoring:read"]);
    let id = "00000000-0000-0000-0000-000000000000";

    for request in [
        management_api::permissions_request(None),
        management_api::roles_request(None),
        management_api::create_role_request(None, payload.clone()),
        management_api::update_role_request(None, "not-a-uuid", json!({})),
        management_api::delete_role_request(None, id),
        management_api::users_request(None, "someone"),
        management_api::replace_user_roles_request(None, "not-a-uuid", &[]),
        management_api::delete_user_request(None, id),
    ] {
        let response = common::send(&app, request).await;
        assert_error(&response, StatusCode::UNAUTHORIZED, "unauthorized");
    }
}

#[sqlx::test]
async fn management_endpoints_forbid_users_without_roles_manage_before_input_checks(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let member = register_user(&app, "member-admin-check@example.com").await;

    for request in [
        management_api::permissions_request(Some(&member.cookie)),
        management_api::roles_request(Some(&member.cookie)),
        management_api::create_role_body_request(Some(&member.cookie), "{\"name\":"),
        management_api::update_role_body_request(Some(&member.cookie), "not-a-uuid", "{}"),
        management_api::delete_role_request(Some(&member.cookie), "not-a-uuid"),
        management_api::users_request(Some(&member.cookie), "someone"),
        management_api::replace_user_roles_body_request(Some(&member.cookie), "not-a-uuid", "{"),
        management_api::delete_user_request(Some(&member.cookie), "not-a-uuid"),
    ] {
        let response = common::send(&app, request).await;
        assert_error(&response, StatusCode::FORBIDDEN, "forbidden");
    }

    let custom = create_role(
        &pool,
        "Role manager",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;
    replace_roles(&pool, member.id, &[custom]).await;
    let admin_cookie = common::admin_login_cookie(&app, "member-admin-check@example.com").await;
    let allowed = common::send(&app, management_api::roles_request(Some(&admin_cookie))).await;
    assert_eq!(allowed.status, StatusCode::OK);

    let admin = register_admin(&app, &pool, "admin-check@example.com").await;
    let permissions = common::send(
        &app,
        management_api::permissions_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(permissions.status, StatusCode::OK);
}
