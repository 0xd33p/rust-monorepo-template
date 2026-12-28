use axum::http::StatusCode;
use notes_backend::features::rbac::Permission;
use sqlx::PgPool;

use crate::{
    common::{self, management_api},
    support::{create_role, register_admin, register_user},
};

#[sqlx::test]
async fn assigning_roles_manage_takes_effect_on_the_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "grant-admin@example.com").await;
    let target = register_user(&app, "grant-target@example.com").await;
    let manager = create_role(&pool, "Assignment manager", &[Permission::RolesManage]).await;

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

    let after = common::send(&app, management_api::roles_request(Some(&target.cookie))).await;
    assert_eq!(after.status, StatusCode::OK);
}
