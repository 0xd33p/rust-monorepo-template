use app_backend::features::rbac::{Permission, TemplatePermission};
use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common::{self, management_api},
    support::{
        create_role, member_permission_codes, permission_catalogue_codes, register_admin,
        register_user, replace_roles,
    },
};

#[sqlx::test]
async fn assigning_roles_manage_takes_effect_on_the_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "grant-admin@example.com").await;
    let target = register_user(&app, "grant-target@example.com").await;
    let manager = create_role(
        &pool,
        "Assignment manager",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;

    let before = common::send(&app, management_api::roles_request(Some(&target.cookie))).await;
    assert_eq!(before.status, StatusCode::FORBIDDEN);

    let assigned = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &[manager.to_string().as_str()],
        ),
    )
    .await;
    assert_eq!(assigned.status, StatusCode::OK);

    let target_admin_cookie = common::admin_login_cookie(&app, "grant-target@example.com").await;
    let after = common::send(
        &app,
        management_api::roles_request(Some(&target_admin_cookie)),
    )
    .await;
    assert_eq!(after.status, StatusCode::OK);
}

#[sqlx::test]
async fn monitoring_read_is_manageable_and_independent_of_roles_manage(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "monitor-admin@example.com").await;
    let target = register_user(&app, "monitor-target@example.com").await;
    let member = register_user(&app, "monitor-member@example.com").await;

    let admin_me = common::send(&app, common::me_request(Some(&admin.cookie))).await;
    assert_eq!(admin_me.status, StatusCode::OK);
    assert_eq!(
        admin_me.json()["permissions"],
        json!(permission_catalogue_codes())
    );

    let member_me = common::send(&app, common::me_request(Some(&member.cookie))).await;
    assert_eq!(
        member_me.json()["permissions"],
        json!(member_permission_codes(&pool).await)
    );

    let created = common::send(
        &app,
        management_api::create_role_request(
            Some(&admin.cookie),
            json!({ "name": "Monitor", "permissions": ["monitoring:read"] }),
        ),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let role = created.json();
    assert_eq!(role["permissions"], json!(["monitoring:read"]));
    let role_id = role["id"].as_str().expect("role id");

    let assigned = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &[role_id],
        ),
    )
    .await;
    assert_eq!(assigned.status, StatusCode::OK);
    let target_me = common::send(&app, common::me_request(Some(&target.cookie))).await;
    assert_eq!(target_me.json()["permissions"], json!(["monitoring:read"]));

    let updated = common::send(
        &app,
        management_api::update_role_request(
            Some(&admin.cookie),
            role_id,
            json!({
                "name": "Monitor",
                "permissions": ["monitoring:read", "roles:manage"]
            }),
        ),
    )
    .await;
    assert_eq!(updated.status, StatusCode::OK);
    assert_eq!(
        updated.json()["permissions"],
        json!(["monitoring:read", "roles:manage"])
    );

    let manager = create_role(
        &pool,
        "Role manager",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;
    replace_roles(&pool, target.id, &[manager]).await;
    let manager_me = common::send(&app, common::me_request(Some(&target.cookie))).await;
    assert_eq!(manager_me.json()["permissions"], json!(["roles:manage"]));
}
