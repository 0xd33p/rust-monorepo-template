mod access;
mod alerts;
mod contract;
mod history;
mod privacy;
mod resources;

use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub(super) struct TestUser {
    pub id: Uuid,
    pub cookie: String,
}

pub(super) async fn register(app: &axum::Router, email: &str) -> TestUser {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    let id = Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("user UUID");
    TestUser {
        id,
        cookie: response.session_cookie_pair(),
    }
}

pub(super) async fn builtin_role_id(pool: &PgPool, key: &str) -> Uuid {
    sqlx::query_scalar("select id from roles where key = $1")
        .bind(key)
        .fetch_one(pool)
        .await
        .expect("built-in role")
}

pub(super) async fn create_role(pool: &PgPool, name: &str, permissions: &[&str]) -> Uuid {
    let role_id: Uuid = sqlx::query_scalar("insert into roles (name) values ($1) returning id")
        .bind(name)
        .fetch_one(pool)
        .await
        .expect("create role");
    for permission in permissions {
        sqlx::query("insert into role_permissions (role_id, permission_code) values ($1, $2)")
            .bind(role_id)
            .bind(permission)
            .execute(pool)
            .await
            .expect("grant permission");
    }
    role_id
}

pub(super) async fn replace_roles(pool: &PgPool, user_id: Uuid, role_ids: &[Uuid]) {
    sqlx::query("delete from user_roles where user_id = $1")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("clear roles");
    for role_id in role_ids {
        sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
            .bind(user_id)
            .bind(role_id)
            .execute(pool)
            .await
            .expect("assign role");
    }
}

pub(super) async fn register_admin(app: &axum::Router, pool: &PgPool, email: &str) -> TestUser {
    let user = register(app, email).await;
    let admin = builtin_role_id(pool, "admin").await;
    replace_roles(pool, user.id, &[admin]).await;
    let cookie = common::admin_login_cookie(app, email).await;
    TestUser {
        id: user.id,
        cookie,
    }
}

pub(super) fn assert_error(response: &common::TestResponse, status: StatusCode, code: &str) {
    assert_eq!(response.status, status);
    assert_eq!(response.json()["error"]["code"], code);
}
