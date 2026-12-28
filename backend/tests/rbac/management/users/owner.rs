use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common::{self, database::user_roles, management_api, setup_api},
    support::{register_admin, register_user, role_id_by_key},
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
async fn deleting_non_owner_users_is_not_supported_and_leaves_them_intact(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "delete-admin@example.com").await;
    let target = register_user(&app, "delete-target@example.com").await;

    let deleted = common::send(
        &app,
        management_api::delete_user_request(Some(&admin.cookie), &target.id.to_string()),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NOT_FOUND);
    assert_eq!(deleted.json()["error"]["code"], "not_found");

    let still_there: bool = sqlx::query_scalar("select exists (select 1 from users where id = $1)")
        .bind(target.id)
        .fetch_one(&pool)
        .await
        .expect("target exists");
    assert!(still_there);
    assert_eq!(
        user_roles(&pool, target.id).await,
        vec!["member".to_owned()]
    );
}
