use chrono::{DateTime, Utc};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::features::auth::{self, User, is_unique_violation};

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

impl CompleteSetupError {
    pub fn is_database_error(&self) -> bool {
        matches!(self, Self::Database(_))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SetupPhase {
    Pending,
    Completed,
}

pub enum GrantAdminError {
    SetupCompleted,
    MissingAdminRole,
    Database(sqlx::Error),
}

impl From<sqlx::Error> for GrantAdminError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

pub struct GrantOutcome {
    pub already_admin: bool,
    pub completed_setup: bool,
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

pub async fn setup_phase(pool: &PgPool) -> Result<SetupPhase, sqlx::Error> {
    Ok(match completed_at(pool).await? {
        Some(_) => SetupPhase::Completed,
        None => SetupPhase::Pending,
    })
}

async fn lock_setup(
    transaction: &mut Transaction<'_, Postgres>,
) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select completed_at as "completed_at: DateTime<Utc>"
        from instance_setup
        where singleton = true
        for update
        "#
    )
    .fetch_one(&mut **transaction)
    .await
}

async fn admin_role_id(
    transaction: &mut Transaction<'_, Postgres>,
) -> Result<Option<Uuid>, sqlx::Error> {
    sqlx::query_scalar!(r#"select id from roles where key = 'admin'"#)
        .fetch_optional(&mut **transaction)
        .await
}

async fn assign_role(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    role_id: Uuid,
) -> Result<bool, sqlx::Error> {
    let assignment = sqlx::query!(
        r#"
        insert into user_roles (user_id, role_id)
        values ($1, $2)
        on conflict (user_id, role_id) do nothing
        "#,
        user_id,
        role_id
    )
    .execute(&mut **transaction)
    .await?;
    Ok(assignment.rows_affected() == 1)
}

async fn mark_setup_complete(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
) -> Result<(), sqlx::Error> {
    let updated = sqlx::query!(
        r#"
        update instance_setup
        set completed_at = now(), owner_user_id = $1
        where singleton = true and completed_at is null
        "#,
        user_id
    )
    .execute(&mut **transaction)
    .await?;
    if updated.rows_affected() != 1 {
        return Err(sqlx::Error::RowNotFound);
    }
    Ok(())
}

pub async fn complete(
    pool: &PgPool,
    email: &str,
    password_hash: &str,
) -> Result<User, CompleteSetupError> {
    let mut transaction = pool.begin().await?;

    let completed_at = lock_setup(&mut transaction).await?;
    if completed_at.is_some() {
        transaction.rollback().await?;
        return Err(CompleteSetupError::Completed);
    }

    let user = match auth::insert_verified_user(&mut *transaction, email, password_hash).await {
        Ok(user) => user,
        Err(error) if is_unique_violation(&error) => {
            transaction.rollback().await?;
            return Err(CompleteSetupError::EmailTaken);
        }
        Err(error) => return Err(error.into()),
    };

    let Some(admin_role_id) = admin_role_id(&mut transaction).await? else {
        return Err(sqlx::Error::RowNotFound.into());
    };
    if !assign_role(&mut transaction, user.id, admin_role_id).await? {
        return Err(sqlx::Error::RowNotFound.into());
    }

    mark_setup_complete(&mut transaction, user.id).await?;

    transaction.commit().await?;
    Ok(user)
}

pub async fn grant_admin(
    pool: &PgPool,
    user_id: Uuid,
    phase: SetupPhase,
) -> Result<GrantOutcome, GrantAdminError> {
    let mut transaction = pool.begin().await?;

    let completed_at = lock_setup(&mut transaction).await?;
    if phase == SetupPhase::Pending && completed_at.is_some() {
        transaction.rollback().await?;
        return Err(GrantAdminError::SetupCompleted);
    }

    let Some(admin_role_id) = admin_role_id(&mut transaction).await? else {
        transaction.rollback().await?;
        return Err(GrantAdminError::MissingAdminRole);
    };
    let assigned = assign_role(&mut transaction, user_id, admin_role_id).await?;

    let completed_setup = if completed_at.is_none() {
        mark_setup_complete(&mut transaction, user_id).await?;
        true
    } else {
        false
    };

    transaction.commit().await?;
    Ok(GrantOutcome {
        already_admin: !assigned,
        completed_setup,
    })
}
