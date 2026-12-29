use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use super::throttle;

pub async fn update_password(
    pool: &PgPool,
    user_id: Uuid,
    password_hash: &str,
) -> Result<i32, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let password_version = update_password_in_transaction(&mut tx, user_id, password_hash)
        .await?
        .ok_or(sqlx::Error::RowNotFound)?;
    tx.commit().await?;
    Ok(password_version)
}

pub async fn update_password_in_transaction(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    password_hash: &str,
) -> Result<Option<i32>, sqlx::Error> {
    let password_version = sqlx::query_scalar!(
        r#"
        update users
        set password_hash = $2, password_version = password_version + 1
        where id = $1
        returning password_version
        "#,
        user_id,
        password_hash
    )
    .fetch_optional(&mut **tx)
    .await?;
    let Some(password_version) = password_version else {
        return Ok(None);
    };
    sqlx::query!(
        "delete from password_reset_tokens where user_id = $1",
        user_id
    )
    .execute(&mut **tx)
    .await?;
    throttle::clear_failures(&mut **tx, user_id).await?;
    Ok(Some(password_version))
}
