use app_backend::features::rbac::{Permission, TemplatePermission};
use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common::{self, database::user_roles, management_api},
    support::{
        create_role, member_permission_codes, register_admin, register_user, replace_roles,
        role_id_by_key,
    },
};

#[sqlx::test]
async fn replacing_user_roles_is_transactional_validated_and_applies_on_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "assign-admin@example.com").await;
    let target = register_user(&app, "assign-target@example.com").await;
    let member = role_id_by_key(&pool, "member").await;
    let custom = create_role(
        &pool,
        "Reader",
        &[Permission::Template(TemplatePermission::MonitoringRead)],
    )
    .await;

    let unauthenticated = common::send(
        &app,
        management_api::replace_user_roles_request(None, &target.id.to_string(), &[]),
    )
    .await;
    assert_eq!(unauthenticated.status, StatusCode::UNAUTHORIZED);

    let forbidden = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&target.cookie),
            &target.id.to_string(),
            &[],
        ),
    )
    .await;
    assert_eq!(forbidden.status, StatusCode::FORBIDDEN);
    assert_eq!(forbidden.json()["error"]["code"], "forbidden");

    let invalid_path = common::send(
        &app,
        management_api::replace_user_roles_request(Some(&admin.cookie), "not-a-uuid", &[]),
    )
    .await;
    assert_eq!(invalid_path.status, StatusCode::BAD_REQUEST);
    assert_eq!(invalid_path.json()["error"]["code"], "bad_request");

    let malformed_role = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &["not-a-uuid"],
        ),
    )
    .await;
    assert_eq!(malformed_role.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(malformed_role.json()["error"]["code"], "validation_error");
    assert_eq!(malformed_role.json()["error"]["field"], "role_ids");

    let malformed_json = common::send(
        &app,
        management_api::replace_user_roles_body_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            "{",
        ),
    )
    .await;
    assert_eq!(malformed_json.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed_json.json()["error"]["code"], "bad_request");

    let missing_user = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &Uuid::new_v4().to_string(),
            &[custom.to_string().as_str()],
        ),
    )
    .await;
    assert_eq!(missing_user.status, StatusCode::NOT_FOUND);
    assert_eq!(missing_user.json()["error"]["code"], "not_found");

    let missing_role = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &[
                custom.to_string().as_str(),
                Uuid::new_v4().to_string().as_str(),
            ],
        ),
    )
    .await;
    assert_eq!(missing_role.status, StatusCode::NOT_FOUND);
    assert_eq!(missing_role.json()["error"]["code"], "not_found");
    assert_eq!(
        user_roles(&pool, target.id).await,
        vec!["member".to_owned()],
        "rejected assignment must leave roles unchanged"
    );

    let replaced = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &[
                custom.to_string().as_str(),
                custom.to_string().as_str(),
                member.to_string().as_str(),
            ],
        ),
    )
    .await;
    assert_eq!(replaced.status, StatusCode::OK);
    let body = replaced.json();
    assert_eq!(body["id"], target.id.to_string());
    assert_eq!(body["email"], "assign-target@example.com");
    assert_eq!(body["is_owner"], false);
    let mut expected_roles = vec![member.to_string(), custom.to_string()];
    expected_roles.sort();
    let mut actual_roles: Vec<String> = body["role_ids"]
        .as_array()
        .expect("role ids")
        .iter()
        .map(|value| value.as_str().expect("role id").to_owned())
        .collect();
    actual_roles.sort();
    assert_eq!(actual_roles, expected_roles);

    let me = common::send(&app, common::me_request(Some(&target.cookie))).await;
    let mut expected_permissions = member_permission_codes(&pool).await;
    expected_permissions.push("monitoring:read".to_owned());
    expected_permissions.sort_unstable();
    assert_eq!(me.json()["permissions"], json!(expected_permissions));

    let revoked = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &[custom.to_string().as_str()],
        ),
    )
    .await;
    assert_eq!(revoked.status, StatusCode::OK);
    let after = common::send(&app, common::me_request(Some(&target.cookie))).await;
    assert_eq!(after.json()["permissions"], json!(["monitoring:read"]));

    let clear = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&admin.cookie),
            &target.id.to_string(),
            &[],
        ),
    )
    .await;
    assert_eq!(clear.status, StatusCode::OK);
    let after_clear = common::send(&app, common::me_request(Some(&target.cookie))).await;
    assert_eq!(after_clear.json()["permissions"], json!([]));
}

#[sqlx::test]
async fn concurrent_user_role_replacements_cannot_remove_the_final_roles_manage_holder(
    pool: PgPool,
) {
    let app = common::setup(pool.clone()).await;
    let first_user = register_user(&app, "concurrent-assign-first@example.com").await;
    let second_user = register_user(&app, "concurrent-assign-second@example.com").await;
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
    let first_cookie =
        common::admin_login_cookie(&app, "concurrent-assign-first@example.com").await;
    let second_cookie =
        common::admin_login_cookie(&app, "concurrent-assign-second@example.com").await;

    let first_request = management_api::replace_user_roles_request(
        Some(&first_cookie),
        &first_user.id.to_string(),
        &[],
    );
    let second_request = management_api::replace_user_roles_request(
        Some(&second_cookie),
        &second_user.id.to_string(),
        &[],
    );
    let (first, second) = tokio::join!(
        common::send(&app, first_request),
        common::send(&app, second_request)
    );

    let statuses = [first.status, second.status];
    assert_eq!(
        statuses
            .iter()
            .filter(|status| **status == StatusCode::OK)
            .count(),
        1,
        "statuses were {statuses:?}"
    );
    assert_eq!(
        statuses
            .iter()
            .filter(|status| **status == StatusCode::CONFLICT)
            .count(),
        1,
        "statuses were {statuses:?}"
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
