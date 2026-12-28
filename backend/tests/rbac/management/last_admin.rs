use app_backend::features::rbac::{Permission, TemplatePermission};
use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common::{self, management_api},
    support::{assign_role, create_role, register_user, replace_roles},
};

#[sqlx::test]
async fn removing_roles_manage_from_the_last_holder_is_rejected_under_lock(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user = register_user(&app, "last-holder@example.com").await;
    let manager = create_role(
        &pool,
        "Manager",
        &[
            Permission::Template(TemplatePermission::RolesManage),
            Permission::Template(TemplatePermission::MonitoringRead),
        ],
    )
    .await;
    replace_roles(&pool, user.id, &[manager]).await;
    let admin_cookie = common::admin_login_cookie(&app, "last-holder@example.com").await;

    let rejected = common::send(
        &app,
        management_api::update_role_request(
            Some(&admin_cookie),
            &manager.to_string(),
            json!({"name": "Renamed manager", "permissions": ["monitoring:read"]}),
        ),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::CONFLICT);
    assert_eq!(rejected.json()["error"]["code"], "last_admin_required");

    let stored: (String, Vec<String>) = sqlx::query_as(
        r#"
        select r.name,
               coalesce(
                   array_agg(rp.permission_code order by rp.permission_code)
                       filter (where rp.permission_code is not null),
                   '{}'
               )
        from roles r
        left join role_permissions rp on rp.role_id = r.id
        where r.id = $1
        group by r.id
        "#,
    )
    .bind(manager)
    .fetch_one(&pool)
    .await
    .expect("stored role");
    assert_eq!(stored.0, "Manager");
    assert_eq!(stored.1, vec!["monitoring:read", "roles:manage"]);

    let still_allowed =
        common::send(&app, management_api::roles_request(Some(&admin_cookie))).await;
    assert_eq!(still_allowed.status, StatusCode::OK);
}

#[sqlx::test]
async fn concurrent_role_edits_cannot_remove_the_final_roles_manage_capability(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let first_user = register_user(&app, "concurrent-first@example.com").await;
    let second_user = register_user(&app, "concurrent-second@example.com").await;
    let first_role = create_role(
        &pool,
        "Manager one",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;
    let second_role = create_role(
        &pool,
        "Manager two",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;
    replace_roles(&pool, first_user.id, &[first_role]).await;
    replace_roles(&pool, second_user.id, &[second_role]).await;
    let first_cookie = common::admin_login_cookie(&app, "concurrent-first@example.com").await;
    let second_cookie = common::admin_login_cookie(&app, "concurrent-second@example.com").await;

    let first_request = management_api::update_role_request(
        Some(&first_cookie),
        &first_role.to_string(),
        json!({"name": "Manager one", "permissions": []}),
    );
    let second_request = management_api::update_role_request(
        Some(&second_cookie),
        &second_role.to_string(),
        json!({"name": "Manager two", "permissions": []}),
    );
    let (first, second) = tokio::join!(
        common::send(&app, first_request),
        common::send(&app, second_request)
    );

    let mut statuses = [first.status, second.status];
    statuses.sort();
    assert_eq!(
        statuses,
        [StatusCode::OK, StatusCode::CONFLICT],
        "statuses were {:?}",
        statuses
    );
    let conflict = if first.status == StatusCode::CONFLICT {
        &first
    } else {
        &second
    };
    assert_eq!(conflict.json()["error"]["code"], "last_admin_required");

    let holders: i64 = sqlx::query_scalar(
        r#"
        select count(distinct ur.user_id)
        from user_roles ur
        join role_permissions rp on rp.role_id = ur.role_id
        where rp.permission_code = 'roles:manage'
        "#,
    )
    .fetch_one(&pool)
    .await
    .expect("roles:manage holder count");
    assert_eq!(holders, 1);
}

#[sqlx::test]
async fn removing_manage_permission_is_allowed_when_another_role_grants_it(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let first_user = register_user(&app, "allowed-first@example.com").await;
    let second_user = register_user(&app, "allowed-second@example.com").await;
    let first_role = create_role(
        &pool,
        "Delegated",
        &[Permission::Template(TemplatePermission::RolesManage)],
    )
    .await;
    let admin_role = crate::support::role_id_by_key(&pool, "admin").await;
    replace_roles(&pool, first_user.id, &[first_role]).await;
    assign_role(&pool, second_user.id, admin_role).await;
    let first_cookie = common::admin_login_cookie(&app, "allowed-first@example.com").await;

    let updated = common::send(
        &app,
        management_api::update_role_request(
            Some(&first_cookie),
            &first_role.to_string(),
            json!({"name": "Delegated", "permissions": ["monitoring:read"]}),
        ),
    )
    .await;
    assert_eq!(updated.status, StatusCode::OK);

    let after = common::send(&app, management_api::roles_request(Some(&first_cookie))).await;
    assert_eq!(after.status, StatusCode::FORBIDDEN);
    assert_eq!(after.json()["error"]["code"], "forbidden");
}
