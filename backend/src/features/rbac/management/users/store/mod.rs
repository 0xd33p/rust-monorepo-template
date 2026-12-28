use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

mod mutations;
mod search;

pub use mutations::{reject_owner_deletion, replace_user_roles};
pub use search::search_users;

pub enum UserRoleError {
    Database(sqlx::Error),
    NotFound,
    ProtectedOwner,
    LastAdminRequired,
}

impl From<sqlx::Error> for UserRoleError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl UserRoleError {
    pub fn is_database_error(&self) -> bool {
        matches!(self, Self::Database(_))
    }
}

#[derive(Serialize)]
pub struct UserSummary {
    pub id: Uuid,
    pub email: String,
    pub created_at: DateTime<Utc>,
    pub role_ids: Vec<Uuid>,
    pub is_owner: bool,
}

pub struct UserRolesUpdate {
    pub user: UserSummary,
    pub previous_role_ids: Vec<Uuid>,
}

impl UserRolesUpdate {
    pub fn granted_role_ids(&self) -> Vec<Uuid> {
        self.user
            .role_ids
            .iter()
            .filter(|role_id| !self.previous_role_ids.contains(role_id))
            .copied()
            .collect()
    }

    pub fn revoked_role_ids(&self) -> Vec<Uuid> {
        self.previous_role_ids
            .iter()
            .filter(|role_id| !self.user.role_ids.contains(role_id))
            .copied()
            .collect()
    }
}

struct UserRow {
    id: Uuid,
    email: String,
    created_at: DateTime<Utc>,
}

struct AssignmentRow {
    user_id: Uuid,
    role_id: Uuid,
}

async fn begin_user_change(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<(Transaction<'_, Postgres>, Option<Uuid>, UserRow), UserRoleError> {
    let mut transaction = pool.begin().await?;
    let owner_user_id = lock_setup(&mut transaction).await?;
    let user = fetch_user(&mut transaction, user_id)
        .await?
        .ok_or(UserRoleError::NotFound)?;
    Ok((transaction, owner_user_id, user))
}

async fn lock_setup(
    transaction: &mut Transaction<'_, Postgres>,
) -> Result<Option<Uuid>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select owner_user_id
        from instance_setup
        where singleton = true
        for update
        "#
    )
    .fetch_one(&mut **transaction)
    .await
}

async fn fetch_user(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
) -> Result<Option<UserRow>, sqlx::Error> {
    sqlx::query_as!(
        UserRow,
        r#"
        select id, email, created_at as "created_at: DateTime<Utc>"
        from users
        where id = $1
        for update
        "#,
        user_id
    )
    .fetch_optional(&mut **transaction)
    .await
}

async fn ensure_roles_exist(
    transaction: &mut Transaction<'_, Postgres>,
    role_ids: &[Uuid],
) -> Result<bool, UserRoleError> {
    if role_ids.is_empty() {
        return Ok(true);
    }
    let found: i64 = sqlx::query_scalar!(
        r#"
        select count(*) as "count!"
        from roles
        where id = any($1)
        "#,
        role_ids
    )
    .fetch_one(&mut **transaction)
    .await?;
    Ok(found == role_ids.len() as i64)
}

async fn fetch_role_ids(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
) -> Result<Vec<Uuid>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select role_id
        from user_roles
        where user_id = $1
        order by role_id
        "#,
        user_id
    )
    .fetch_all(&mut **transaction)
    .await
}

async fn roles_grant_manage(
    transaction: &mut Transaction<'_, Postgres>,
    role_ids: &[Uuid],
) -> Result<bool, sqlx::Error> {
    if role_ids.is_empty() {
        return Ok(false);
    }
    sqlx::query_scalar!(
        r#"
        select exists (
            select 1
            from role_permissions
            where role_id = any($1)
              and permission_code = 'roles:manage'
        ) as "exists!"
        "#,
        role_ids
    )
    .fetch_one(&mut **transaction)
    .await
}

async fn roles_manage_holder_exists(
    transaction: &mut Transaction<'_, Postgres>,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select exists (
            select 1
            from user_roles ur
            join role_permissions rp on rp.role_id = ur.role_id
            where rp.permission_code = 'roles:manage'
        ) as "exists!"
        "#
    )
    .fetch_one(&mut **transaction)
    .await
}
