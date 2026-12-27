use chrono::{DateTime, Utc};
use sqlx::PgPool;

use crate::features::auth::User;

pub enum CompleteSetupError {
    Completed,
    EmailTaken,
    Database(sqlx::Error),
}

impl From<sqlx::Error> for CompleteSetupError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

pub async fn completed_at(pool: &PgPool) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select completed_at as "completed_at: DateTime<Utc>"
        from instance_setup
        where singleton = true
        "#
    )
    .fetch_one(pool)
    .await
}

pub async fn complete(
    pool: &PgPool,
    email: &str,
    password_hash: &str,
) -> Result<User, CompleteSetupError> {
    let mut transaction = pool.begin().await?;

    let completed_at = sqlx::query_scalar!(
        r#"
        select completed_at as "completed_at: DateTime<Utc>"
        from instance_setup
        where singleton = true
        for update
        "#
    )
    .fetch_one(&mut *transaction)
    .await?;
    if completed_at.is_some() {
        transaction.rollback().await?;
        return Err(CompleteSetupError::Completed);
    }

    let user = match sqlx::query_as!(
        User,
        r#"
        insert into users (email, password_hash)
        values ($1, $2)
        returning id, email, password_hash, created_at as "created_at: DateTime<Utc>"
        "#,
        email,
        password_hash
    )
    .fetch_one(&mut *transaction)
    .await
    {
        Ok(user) => user,
        Err(error) if is_unique_violation(&error) => {
            transaction.rollback().await?;
            return Err(CompleteSetupError::EmailTaken);
        }
        Err(error) => return Err(error.into()),
    };

    let assignment = sqlx::query!(
        r#"
        insert into user_roles (user_id, role_id)
        select $1, id
        from roles
        where key = 'admin'
        "#,
        user.id
    )
    .execute(&mut *transaction)
    .await?;
    if assignment.rows_affected() != 1 {
        return Err(sqlx::Error::RowNotFound.into());
    }

    let updated = sqlx::query!(
        r#"
        update instance_setup
        set completed_at = now(), owner_user_id = $1
        where singleton = true and completed_at is null
        "#,
        user.id
    )
    .execute(&mut *transaction)
    .await?;
    if updated.rows_affected() != 1 {
        return Err(sqlx::Error::RowNotFound.into());
    }

    transaction.commit().await?;
    Ok(user)
}

fn is_unique_violation(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .is_some_and(|database_error| database_error.is_unique_violation())
}
