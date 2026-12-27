use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Clone)]
pub struct Note {
    pub id: Uuid,
    pub title: String,
    pub body: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct NoteResponse {
    pub id: Uuid,
    pub title: String,
    pub body: String,
    pub created_at: DateTime<Utc>,
}

impl From<Note> for NoteResponse {
    fn from(note: Note) -> Self {
        Self {
            id: note.id,
            title: note.title,
            body: note.body,
            created_at: note.created_at,
        }
    }
}

pub async fn insert(
    pool: &PgPool,
    owner_id: Uuid,
    title: &str,
    body: &str,
) -> Result<Note, sqlx::Error> {
    sqlx::query_as!(
        Note,
        r#"
        insert into notes (owner_id, title, body)
        values ($1, $2, $3)
        returning
            id,
            title,
            body,
            created_at as "created_at: DateTime<Utc>"
        "#,
        owner_id,
        title,
        body
    )
    .fetch_one(pool)
    .await
}

pub async fn list_for_owner(pool: &PgPool, owner_id: Uuid) -> Result<Vec<Note>, sqlx::Error> {
    sqlx::query_as!(
        Note,
        r#"
        select
            id,
            title,
            body,
            created_at as "created_at: DateTime<Utc>"
        from notes
        where owner_id = $1
        order by created_at desc, id desc
        "#,
        owner_id
    )
    .fetch_all(pool)
    .await
}

pub async fn delete_for_owner(
    pool: &PgPool,
    id: Uuid,
    owner_id: Uuid,
) -> Result<Option<Uuid>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        delete from notes
        where id = $1 and owner_id = $2
        returning id
        "#,
        id,
        owner_id
    )
    .fetch_optional(pool)
    .await
}
