mod auth;
mod background;
mod database;

use axum::Router;
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

pub(super) fn auth_count(body: &Value, event: &str) -> u64 {
    body["auth"][event]
        .as_u64()
        .unwrap_or_else(|| panic!("auth.{event} count in {body}"))
}

pub(super) async fn register_admin(app: &Router, pool: &PgPool, email: &str) -> String {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, axum::http::StatusCode::CREATED);
    let id = Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("user UUID");
    sqlx::query(
        r#"
        insert into user_roles (user_id, role_id)
        select $1, id from roles where key = 'admin'
        "#,
    )
    .bind(id)
    .execute(pool)
    .await
    .expect("assign admin role");
    common::admin_login_cookie(app, email).await
}

pub(super) fn rendered_metrics(
    monitoring: &notes_backend::features::monitoring::Monitoring,
) -> String {
    String::from_utf8(monitoring.render().expect("metrics should encode"))
        .expect("metrics are UTF-8")
}
