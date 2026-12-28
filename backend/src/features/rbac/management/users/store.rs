use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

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

struct UserRow {
    id: Uuid,
    email: String,
    created_at: DateTime<Utc>,
}

struct AssignmentRow {
    user_id: Uuid,
    role_id: Uuid,
}

pub async fn search_users(pool: &PgPool, query: &str) -> Result<Vec<UserSummary>, sqlx::Error> {
    let rows = sqlx::query_as!(
        UserRow,
        r#"
        select u.id, u.email, u.created_at as "created_at: DateTime<Utc>"
        from users u
        cross join instance_setup s
        where s.singleton = true
          and strpos(u.email, $1) > 0
        order by u.email
        limit 50
        "#,
        query
    )
    .fetch_all(pool)
    .await?;
    if rows.is_empty() {
        return Ok(Vec::new());
    }

    let owner_user_id: Option<Uuid> =
        sqlx::query_scalar!("select owner_user_id from instance_setup where singleton = true")
            .fetch_one(pool)
            .await?;
    let user_ids: Vec<Uuid> = rows.iter().map(|row| row.id).collect();
    let assignments = sqlx::query_as!(
        AssignmentRow,
        r#"
        select user_id, role_id
        from user_roles
        where user_id = any($1)
        order by user_id, role_id
        "#,
        &user_ids
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| {
            let role_ids = assignments
                .iter()
                .filter(|assignment| assignment.user_id == row.id)
                .map(|assignment| assignment.role_id)
                .collect();
            UserSummary {
                is_owner: Some(row.id) == owner_user_id,
                id: row.id,
                email: row.email,
                created_at: row.created_at,
                role_ids,
            }
        })
        .collect())
}

pub async fn replace_user_roles(
    pool: &PgPool,
    user_id: Uuid,
    role_ids: Vec<Uuid>,
) -> Result<UserRolesUpdate, UserRoleError> {
    let mut transaction = pool.begin().await?;
    let owner_user_id = lock_setup(&mut transaction).await?;

    let user = fetch_user(&mut transaction, user_id)
        .await?
        .ok_or(UserRoleError::NotFound)?;
    if !ensure_roles_exist(&mut transaction, &role_ids).await? {
        transaction.rollback().await?;
        return Err(UserRoleError::NotFound);
    }

    let previous_role_ids = fetch_role_ids(&mut transaction, user_id).await?;
    if owner_user_id == Some(user_id) && !roles_grant_manage(&mut transaction, &role_ids).await? {
        transaction.rollback().await?;
        return Err(UserRoleError::ProtectedOwner);
    }

    sqlx::query!("delete from user_roles where user_id = $1", user_id)
        .execute(&mut *transaction)
        .await?;
    for role_id in &role_ids {
        sqlx::query!(
            r#"
            insert into user_roles (user_id, role_id)
            values ($1, $2)
            "#,
            user_id,
            role_id
        )
        .execute(&mut *transaction)
        .await?;
    }
    if !roles_manage_holder_exists(&mut transaction).await? {
        transaction.rollback().await?;
        return Err(UserRoleError::LastAdminRequired);
    }

    transaction.commit().await?;
    let mut sorted_role_ids = role_ids;
    sorted_role_ids.sort();
    Ok(UserRolesUpdate {
        user: UserSummary {
            id: user.id,
            email: user.email,
            created_at: user.created_at,
            role_ids: sorted_role_ids,
            is_owner: owner_user_id == Some(user_id),
        },
        previous_role_ids,
    })
}

pub async fn delete_user(pool: &PgPool, user_id: Uuid) -> Result<UserSummary, UserRoleError> {
    let mut transaction = pool.begin().await?;
    let owner_user_id = lock_setup(&mut transaction).await?;

    let user = fetch_user(&mut transaction, user_id)
        .await?
        .ok_or(UserRoleError::NotFound)?;
    if owner_user_id == Some(user_id) {
        transaction.rollback().await?;
        return Err(UserRoleError::ProtectedOwner);
    }
    let role_ids = fetch_role_ids(&mut transaction, user_id).await?;
    sqlx::query!("delete from users where id = $1", user_id)
        .execute(&mut *transaction)
        .await?;
    if !roles_manage_holder_exists(&mut transaction).await? {
        transaction.rollback().await?;
        return Err(UserRoleError::LastAdminRequired);
    }

    transaction.commit().await?;
    Ok(UserSummary {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        role_ids,
        is_owner: false,
    })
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
