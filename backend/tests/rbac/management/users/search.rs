use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

use crate::{
    common::{self, management_api},
    support::{register_admin, register_user, role_id_by_key},
};

#[sqlx::test]
async fn user_search_requires_roles_manage_and_matches_email_case_insensitively(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "search-admin@example.com").await;
    let target = register_user(&app, "Target.Person@Example.com").await;

    let unauthenticated = common::send(&app, management_api::users_request(None, "target")).await;
    assert_eq!(unauthenticated.status, StatusCode::UNAUTHORIZED);
    assert_eq!(unauthenticated.json()["error"]["code"], "unauthorized");

    let member = register_user(&app, "search-member@example.com").await;
    let forbidden = common::send(
        &app,
        management_api::users_request(Some(&member.cookie), "target"),
    )
    .await;
    assert_eq!(forbidden.status, StatusCode::FORBIDDEN);
    assert_eq!(forbidden.json()["error"]["code"], "forbidden");

    let found = common::send(
        &app,
        management_api::users_request(Some(&admin.cookie), "  TARGET.person "),
    )
    .await;
    assert_eq!(found.status, StatusCode::OK);
    let users = found.json();
    let users = users.as_array().expect("users array");
    assert_eq!(users.len(), 1);
    assert_eq!(users[0]["id"], target.id.to_string());
    assert_eq!(users[0]["email"], "target.person@example.com");
    assert_eq!(users[0]["is_owner"], false);
    assert_eq!(
        users[0]["role_ids"],
        json!([role_id_by_key(&pool, "member").await.to_string()])
    );

    let owner = common::send(
        &app,
        management_api::users_request(Some(&admin.cookie), "SEARCH-ADMIN"),
    )
    .await;
    assert_eq!(owner.status, StatusCode::OK);
    assert_eq!(owner.json()[0]["is_owner"], false);

    let blank = common::send(&app, management_api::users_request(Some(&admin.cookie), ""));
    let blank = blank.await;
    assert_eq!(blank.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(blank.json()["error"]["code"], "validation_error");
    assert_eq!(blank.json()["error"]["field"], "email");
}
