use axum::{Router, http::StatusCode};
use notes_backend::features::rbac::Permission;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub use crate::common::notes::{
    create_note_body_request, create_note_request, delete_note_request, list_notes_request,
    note_payload,
};

pub struct RegisteredUser {
    pub id: Uuid,
    pub cookie: String,
}

pub async fn register_user(app: &Router, email: &str) -> RegisteredUser {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    let id = Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("user UUID");
    RegisteredUser {
        id,
        cookie: response.session_cookie_pair(),
    }
}

pub async fn role_id_by_key(pool: &PgPool, key: &str) -> Uuid {
    sqlx::query_scalar("select id from roles where key = $1")
        .bind(key)
        .fetch_one(pool)
        .await
        .expect("built-in role")
}

pub fn permission_catalogue_codes() -> Vec<&'static str> {
    vec![
        "monitoring:read",
        "notes:create",
        "notes:delete",
        "notes:read",
        "notes:update",
        "roles:manage",
    ]
}

pub fn member_permission_codes() -> Vec<&'static str> {
    vec!["notes:create", "notes:delete", "notes:read", "notes:update"]
}

pub const MEMBER_DENIED_PERMISSIONS: [&str; 2] = ["roles:manage", "monitoring:read"];

pub async fn add_permission(pool: &PgPool, code: &str, description: &str) {
    sqlx::query("insert into permissions (code, description) values ($1, $2)")
        .bind(code)
        .bind(description)
        .execute(pool)
        .await
        .expect("insert permission");
}

pub async fn grant_permission(
    pool: &PgPool,
    role_key: &str,
    code: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"
        insert into role_permissions (role_id, permission_code)
        select id, $2 from roles where key = $1
        "#,
    )
    .bind(role_key)
    .bind(code)
    .execute(pool)
    .await
    .map(|_| ())
}

pub async fn role_permission_codes(pool: &PgPool, key: &str) -> Vec<String> {
    sqlx::query_scalar(
        r#"
        select rp.permission_code
        from role_permissions rp
        join roles r on r.id = rp.role_id
        where r.key = $1
        order by rp.permission_code
        "#,
    )
    .bind(key)
    .fetch_all(pool)
    .await
    .expect("role permissions")
}

pub async fn register_admin(app: &Router, pool: &PgPool, email: &str) -> RegisteredUser {
    let user = register_user(app, email).await;
    let admin = role_id_by_key(pool, "admin").await;
    replace_roles(pool, user.id, &[admin]).await;
    let cookie = common::admin_login_cookie(app, email).await;
    RegisteredUser {
        id: user.id,
        cookie,
    }
}

pub async fn clear_roles(pool: &PgPool, user_id: Uuid) {
    sqlx::query("delete from user_roles where user_id = $1")
        .bind(user_id)
        .execute(pool)
        .await
        .expect("clear roles");
}

pub async fn create_role(pool: &PgPool, name: &str, permissions: &[Permission]) -> Uuid {
    let role_id: Uuid = sqlx::query_scalar("insert into roles (name) values ($1) returning id")
        .bind(name)
        .fetch_one(pool)
        .await
        .expect("create role");
    for permission in permissions {
        sqlx::query("insert into role_permissions (role_id, permission_code) values ($1, $2)")
            .bind(role_id)
            .bind(permission.code())
            .execute(pool)
            .await
            .expect("grant permission");
    }
    role_id
}

pub async fn assign_role(pool: &PgPool, user_id: Uuid, role_id: Uuid) {
    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(user_id)
        .bind(role_id)
        .execute(pool)
        .await
        .expect("assign role");
}

pub async fn replace_roles(pool: &PgPool, user_id: Uuid, role_ids: &[Uuid]) {
    clear_roles(pool, user_id).await;
    for role_id in role_ids {
        assign_role(pool, user_id, *role_id).await;
    }
}
