use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

use super::{AssignmentRow, UserRow, UserSummary};

pub async fn search_users(pool: &PgPool, query: &str) -> Result<Vec<UserSummary>, sqlx::Error> {
    let rows = sqlx::query_as!(
        UserRow,
        r#"
        select u.id, u.email, u.created_at as "created_at: DateTime<Utc>"
        from users u
        cross join instance_setup s
        where s.singleton = true
          and strpos(lower(u.email), $1) > 0
        order by u.email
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
