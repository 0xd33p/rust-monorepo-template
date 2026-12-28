use app_backend::{features::rbac::Permission, product::ProductPermission};
use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub fn product_permission(permission: ProductPermission) -> Permission {
    Permission::Product(permission)
}

pub use crate::common::notes::{
    create_note_body_request, create_note_request, delete_note_request, list_notes_request,
    note_payload,
};

pub struct RegisteredUser {
    pub id: Uuid,
    pub cookie: String,
}

pub struct NoteFixture {
    pub app: Router,
    pub pool: PgPool,
    pub cookie: String,
}

impl NoteFixture {
    pub async fn new(pool: PgPool, email: &str) -> Self {
        let app = common::setup(pool.clone()).await;
        let (_, cookie) = register(&app, email).await;
        Self { app, pool, cookie }
    }

    pub async fn create(&self, title: &str, body: &str) -> common::TestResponse {
        common::send(
            &self.app,
            create_note_request(Some(&self.cookie), note_payload(title, body)),
        )
        .await
    }
}

pub async fn register_user(app: &Router, email: &str) -> RegisteredUser {
    let (id, cookie) = register(app, email).await;
    RegisteredUser { id, cookie }
}

pub async fn register(app: &Router, email: &str) -> (Uuid, String) {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    let user_id =
        Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid user UUID");
    (user_id, response.session_cookie_pair())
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

pub async fn replace_roles(pool: &PgPool, user_id: Uuid, role_ids: &[Uuid]) {
    clear_roles(pool, user_id).await;
    for role_id in role_ids {
        sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
            .bind(user_id)
            .bind(role_id)
            .execute(pool)
            .await
            .expect("assign role");
    }
}
