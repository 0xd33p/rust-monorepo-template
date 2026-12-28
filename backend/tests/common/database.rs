use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

pub async fn setup_row(pool: &PgPool) -> (Option<DateTime<Utc>>, Option<Uuid>) {
    sqlx::query_as("select completed_at, owner_user_id from instance_setup where singleton = true")
        .fetch_one(pool)
        .await
        .expect("setup row")
}

pub async fn user_roles(pool: &PgPool, user_id: Uuid) -> Vec<String> {
    sqlx::query_scalar(
        r#"
        select r.key
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1
        order by r.key
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .expect("user roles")
}

pub async fn permission_codes(pool: &PgPool) -> Vec<String> {
    sqlx::query_scalar("select code from permissions order by code")
        .fetch_all(pool)
        .await
        .expect("permission codes")
}

pub async fn role_permission_codes(pool: &PgPool, role_key: &str) -> Vec<String> {
    sqlx::query_scalar(
        r#"
        select rp.permission_code
        from role_permissions rp
        join roles r on r.id = rp.role_id
        where r.key = $1
        order by rp.permission_code
        "#,
    )
    .bind(role_key)
    .fetch_all(pool)
    .await
    .expect("role permission codes")
}
