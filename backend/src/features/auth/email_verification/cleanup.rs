use sqlx::PgPool;

use crate::features::monitoring::{Monitoring, TemplateDatabaseOperation};

pub async fn delete_expired_unverified_users(
    pool: &PgPool,
    monitoring: &Monitoring,
) -> Result<u64, sqlx::Error> {
    let result = monitoring
        .time_database_operation(
            TemplateDatabaseOperation::UnverifiedUsersCleanup,
            sqlx::query!(
                r#"
                delete from users
                where email_verified_at is null
                  and created_at <= now() - interval '24 hours'
                "#
            )
            .execute(pool),
        )
        .await?;
    Ok(result.rows_affected())
}
