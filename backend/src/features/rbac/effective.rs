use sqlx::PgPool;
use uuid::Uuid;

pub async fn effective_permissions(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select distinct rp.permission_code
        from user_roles ur
        join role_permissions rp on rp.role_id = ur.role_id
        where ur.user_id = $1
        order by rp.permission_code
        "#,
        user_id
    )
    .fetch_all(pool)
    .await
}
