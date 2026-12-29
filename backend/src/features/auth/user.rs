use std::fmt;

use axum_login::AuthUser;
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Clone)]
pub struct User {
    pub id: Uuid,
    pub email: String,
    pub password_hash: String,
    pub password_version: i32,
    pub created_at: DateTime<Utc>,
}

impl fmt::Debug for User {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("User")
            .field("id", &self.id)
            .field("email", &self.email)
            .field("created_at", &self.created_at)
            .finish_non_exhaustive()
    }
}

impl AuthUser for User {
    type Id = Uuid;

    fn id(&self) -> Self::Id {
        self.id
    }

    fn session_auth_hash(&self) -> &[u8] {
        self.id.as_bytes()
    }
}

#[derive(Serialize)]
pub struct UserResponse {
    pub id: Uuid,
    pub email: String,
    pub created_at: DateTime<Utc>,
}

impl From<User> for UserResponse {
    fn from(user: User) -> Self {
        Self {
            id: user.id,
            email: user.email,
            created_at: user.created_at,
        }
    }
}

#[derive(Serialize)]
pub struct CurrentUserResponse {
    pub id: Uuid,
    pub email: String,
    pub created_at: DateTime<Utc>,
    pub permissions: Vec<String>,
}

impl CurrentUserResponse {
    pub fn new(user: User, permissions: Vec<String>) -> Self {
        Self {
            id: user.id,
            email: user.email,
            created_at: user.created_at,
            permissions,
        }
    }
}

pub async fn find_by_id(pool: &PgPool, id: Uuid) -> Result<Option<User>, sqlx::Error> {
    sqlx::query_as!(
        User,
        r#"
        select id, email, password_hash, password_version, created_at as "created_at: DateTime<Utc>"
        from users
        where id = $1
        "#,
        id
    )
    .fetch_optional(pool)
    .await
}

pub async fn find_by_email(pool: &PgPool, email: &str) -> Result<Option<User>, sqlx::Error> {
    sqlx::query_as!(
        User,
        r#"
        select id, email, password_hash, password_version, created_at as "created_at: DateTime<Utc>"
        from users
        where email = $1
        "#,
        email
    )
    .fetch_optional(pool)
    .await
}

pub(crate) async fn insert_user<'e, E>(
    executor: E,
    email: &str,
    password_hash: &str,
) -> Result<User, sqlx::Error>
where
    E: sqlx::Executor<'e, Database = sqlx::Postgres>,
{
    sqlx::query_as!(
        User,
        r#"
        insert into users (email, password_hash)
        values ($1, $2)
        returning id, email, password_hash, password_version, created_at as "created_at: DateTime<Utc>"
        "#,
        email,
        password_hash
    )
    .fetch_one(executor)
    .await
}

pub async fn insert(pool: &PgPool, email: &str, password_hash: &str) -> Result<User, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let user = insert_user(&mut *tx, email, password_hash).await?;

    let assignment = sqlx::query!(
        r#"
        insert into user_roles (user_id, role_id)
        select $1, id
        from roles
        where key = 'member'
        "#,
        user.id
    )
    .execute(&mut *tx)
    .await?;
    if assignment.rows_affected() != 1 {
        return Err(sqlx::Error::RowNotFound);
    }

    tx.commit().await?;
    Ok(user)
}
