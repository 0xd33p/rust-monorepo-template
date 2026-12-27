use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

pub(super) struct UserSummary {
    pub(super) id: Uuid,
    pub(super) email: String,
    pub(super) created_at: DateTime<Utc>,
}

pub(super) async fn find_user(
    pool: &PgPool,
    email: &str,
) -> Result<Option<UserSummary>, sqlx::Error> {
    sqlx::query_as!(
        UserSummary,
        r#"
        select id, email, created_at as "created_at: DateTime<Utc>"
        from users
        where email = $1
        "#,
        email
    )
    .fetch_optional(pool)
    .await
}
