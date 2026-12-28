use chrono::{DateTime, Utc};
use sqlx::PgPool;

use super::{GrantRow, PermissionEntry, Role, RoleRow, role_from_row};

pub async fn list_permissions(pool: &PgPool) -> Result<Vec<PermissionEntry>, sqlx::Error> {
    sqlx::query_as!(
        PermissionEntry,
        r#"
        select code, description
        from permissions
        order by code
        "#
    )
    .fetch_all(pool)
    .await
}

pub async fn list_roles(pool: &PgPool) -> Result<Vec<Role>, sqlx::Error> {
    let rows = sqlx::query_as!(
        RoleRow,
        r#"
        select id, key, name, created_at as "created_at: DateTime<Utc>"
        from roles
        order by key nulls last, lower(name)
        "#
    )
    .fetch_all(pool)
    .await?;
    let grants = sqlx::query_as!(
        GrantRow,
        r#"
        select role_id, permission_code
        from role_permissions
        order by role_id, permission_code
        "#
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| {
            let permissions = grants
                .iter()
                .filter(|grant| grant.role_id == row.id)
                .map(|grant| grant.permission_code.clone())
                .collect();
            role_from_row(row, permissions)
        })
        .collect())
}
