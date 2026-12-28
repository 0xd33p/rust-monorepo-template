use axum::http::StatusCode;
use notes_backend::features::rbac::Permission;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common::{self, database::user_roles, management_api, setup_api},
    support::{
        clear_roles, create_role, register_admin, register_user, replace_roles, role_id_by_key,
    },
};

async fn onboard_owner(app: &axum::Router, email: &str) -> (Uuid, String) {
    let response = common::send(
        app,
        setup_api::admin_request(setup_api::SETUP_TOKEN, email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    let id = Uuid::parse_str(response.json()["id"].as_str().expect("owner id")).expect("UUID");
    (id, response.session_cookie_pair())
}

#[sqlx::test]
async fn replacing_user_roles_is_transactional_validated_and_applies_on_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "assign-admin@example.com").await;
    let target = register_user(&app, "assign-target@example.com").await;
    let member = role_id_by_key(&pool, "member").await;
    let custom = create_role(&pool, "Reader", &[Permission::NotesRead]).await;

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
    assert_eq!(
        me.json()["permissions"],
        json!(["notes:create", "notes:delete", "notes:read", "notes:update"])
    );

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
    assert_eq!(after.json()["permissions"], json!(["notes:read"]));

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
async fn protected_owner_cannot_be_demoted_or_deleted(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(setup_api::SETUP_TOKEN)).await;
    let (owner_id, owner_cookie) = onboard_owner(&app, "protected-owner@example.com").await;
    let other_admin = register_admin(&app, &pool, "other-admin@example.com").await;
    let owner_search = common::send(
        &app,
        management_api::users_request(Some(&other_admin.cookie), "protected-owner"),
    )
    .await;
    assert_eq!(owner_search.status, StatusCode::OK);
    assert_eq!(owner_search.json()[0]["id"], owner_id.to_string());
    assert_eq!(owner_search.json()[0]["is_owner"], true);
    let admin_role = role_id_by_key(&pool, "admin").await;
    let member_role = role_id_by_key(&pool, "member").await;

    for cookie in [&owner_cookie, &other_admin.cookie] {
        let demotion = common::send(
            &app,
            management_api::replace_user_roles_request(
                Some(cookie),
                &owner_id.to_string(),
                &[member_role.to_string().as_str()],
            ),
        )
        .await;
        assert_eq!(demotion.status, StatusCode::CONFLICT);
        assert_eq!(demotion.json()["error"]["code"], "protected_owner");
        assert_eq!(
            user_roles(&pool, owner_id).await,
            vec!["admin".to_owned()],
            "owner assignment must stay unchanged"
        );

        let deletion = common::send(
            &app,
            management_api::delete_user_request(Some(cookie), &owner_id.to_string()),
        )
        .await;
        assert_eq!(deletion.status, StatusCode::CONFLICT);
        assert_eq!(deletion.json()["error"]["code"], "protected_owner");
        let still_there: bool =
            sqlx::query_scalar("select exists (select 1 from users where id = $1)")
                .bind(owner_id)
                .fetch_one(&pool)
                .await
                .expect("owner exists");
        assert!(still_there);
        assert_eq!(user_roles(&pool, owner_id).await, vec!["admin".to_owned()]);
    }

    let keeps_admin = common::send(
        &app,
        management_api::replace_user_roles_request(
            Some(&other_admin.cookie),
            &owner_id.to_string(),
            &[
                admin_role.to_string().as_str(),
                member_role.to_string().as_str(),
            ],
        ),
    )
    .await;
    assert_eq!(keeps_admin.status, StatusCode::OK);
    assert_eq!(
        user_roles(&pool, owner_id).await,
        vec!["admin".to_owned(), "member".to_owned()]
    );
}

#[sqlx::test]
async fn deleting_other_users_requires_manage_and_preserves_the_last_admin(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "delete-admin@example.com").await;
    let target = register_user(&app, "delete-target@example.com").await;
    let second_admin = register_user(&app, "delete-second-admin@example.com").await;
    let admin_role = role_id_by_key(&pool, "admin").await;
    replace_roles(&pool, second_admin.id, &[admin_role]).await;

    let missing = common::send(
        &app,
        management_api::delete_user_request(Some(&admin.cookie), &Uuid::new_v4().to_string()),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);

    let invalid = common::send(
        &app,
        management_api::delete_user_request(Some(&admin.cookie), "not-a-uuid"),
    )
    .await;
    assert_eq!(invalid.status, StatusCode::BAD_REQUEST);

    let deleted = common::send(
        &app,
        management_api::delete_user_request(Some(&admin.cookie), &target.id.to_string()),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);
    let gone: bool = sqlx::query_scalar("select not exists (select 1 from users where id = $1)")
        .bind(target.id)
        .fetch_one(&pool)
        .await
        .expect("deleted user");
    assert!(gone);

    clear_roles(&pool, admin.id).await;
    let last_admin = common::send(
        &app,
        management_api::delete_user_request(
            Some(&second_admin.cookie),
            &second_admin.id.to_string(),
        ),
    )
    .await;
    assert_eq!(last_admin.status, StatusCode::CONFLICT);
    assert_eq!(last_admin.json()["error"]["code"], "last_admin_required");
    let still_there: bool = sqlx::query_scalar("select exists (select 1 from users where id = $1)")
        .bind(second_admin.id)
        .fetch_one(&pool)
        .await
        .expect("last admin exists");
    assert!(still_there);
}

#[sqlx::test]
async fn concurrent_user_role_replacements_cannot_remove_the_final_roles_manage_holder(
    pool: PgPool,
) {
    let app = common::setup(pool.clone()).await;
    let first_user = register_user(&app, "concurrent-assign-first@example.com").await;
    let second_user = register_user(&app, "concurrent-assign-second@example.com").await;
    let first_role = create_role(&pool, "Manager one", &[Permission::RolesManage]).await;
    let second_role = create_role(&pool, "Manager two", &[Permission::RolesManage]).await;
    replace_roles(&pool, first_user.id, &[first_role]).await;
    replace_roles(&pool, second_user.id, &[second_role]).await;

    let first_request = management_api::replace_user_roles_request(
        Some(&first_user.cookie),
        &first_user.id.to_string(),
        &[],
    );
    let second_request = management_api::replace_user_roles_request(
        Some(&second_user.cookie),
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
