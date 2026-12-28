use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{add_permission, grant_permission},
};

#[sqlx::test]
async fn registration_assigns_the_member_role(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let response = common::send(
        &app,
        common::register_request("new-member@example.com", common::VALID_PASSWORD),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("user UUID");
    let roles: Vec<Option<String>> = sqlx::query_scalar(
        r#"
        select r.key
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1
        order by r.key
        "#,
    )
    .bind(user_id)
    .fetch_all(&pool)
    .await
    .expect("assigned roles");

    assert_eq!(roles, vec![Some("member".to_owned())]);
}

#[sqlx::test]
async fn member_product_permission_applies_to_existing_and_new_users_on_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let existing = common::send(
        &app,
        common::register_request("existing-member@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(existing.status, StatusCode::CREATED);
    let existing_cookie = existing.session_cookie_pair();

    add_permission(&pool, "products:read", "Read products").await;
    grant_permission(&pool, "member", "products:read")
        .await
        .expect("grant product permission to member");

    for cookie in [
        existing_cookie,
        common::send(
            &app,
            common::register_request("new-member@example.com", common::VALID_PASSWORD),
        )
        .await
        .session_cookie_pair(),
    ] {
        let me = common::send(&app, common::me_request(Some(&cookie))).await;
        assert_eq!(me.status, StatusCode::OK);
        assert_eq!(
            me.json()["permissions"],
            json!([
                "notes:create",
                "notes:delete",
                "notes:read",
                "notes:update",
                "products:read"
            ])
        );
    }
}

#[sqlx::test]
async fn registration_rolls_back_the_user_when_member_assignment_fails(pool: PgPool) {
    sqlx::query("alter table roles disable trigger roles_protect_builtin")
        .execute(&pool)
        .await
        .expect("disable role protection");
    sqlx::query("alter table role_permissions disable trigger role_permissions_protect_builtin")
        .execute(&pool)
        .await
        .expect("disable role permission protection");
    sqlx::query("delete from roles where key = 'member'")
        .execute(&pool)
        .await
        .expect("remove member role");
    let app = common::setup(pool.clone()).await;

    let response = common::send(
        &app,
        common::register_request("rollback@example.com", common::VALID_PASSWORD),
    )
    .await;

    assert_eq!(response.status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(response.json()["error"]["code"], "internal_error");
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
}
