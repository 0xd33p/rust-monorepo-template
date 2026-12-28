use chrono::{DateTime, Utc};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use super::super::super::Permission;
use super::super::validation::ValidatedRole;
use super::{
    DeletedRole, Role, RoleError, RoleRow, RoleUpdate, map_unique_conflict, role_from_permissions,
};

pub async fn create_role(pool: &PgPool, draft: ValidatedRole) -> Result<Role, RoleError> {
    let mut transaction = pool.begin().await?;
    lock_role_mutations(&mut transaction).await?;

    let created = sqlx::query_as!(
        RoleRow,
        r#"
        insert into roles (name)
        values ($1)
        returning id, key, name, created_at as "created_at: DateTime<Utc>"
        "#,
        draft.name
    )
    .fetch_one(&mut *transaction)
    .await;
    let row = map_unique_conflict(created)?;

    replace_permissions(&mut transaction, row.id, &draft.permissions).await?;
    let role = role_from_permissions(row, &draft.permissions);
    transaction.commit().await?;
    Ok(role)
}

pub async fn update_role(
    pool: &PgPool,
    id: Uuid,
    draft: ValidatedRole,
) -> Result<RoleUpdate, RoleError> {
    let mut transaction = pool.begin().await?;
    lock_role_mutations(&mut transaction).await?;

    let existing = sqlx::query_as!(
        RoleRow,
        r#"
        select id, key, name, created_at as "created_at: DateTime<Utc>"
        from roles
        where id = $1
        for update
        "#,
        id
    )
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or(RoleError::NotFound)?;
    if existing.key.is_some() {
        return Err(RoleError::BuiltinRole);
    }

    let previous_permissions = sqlx::query_scalar!(
        r#"
        select permission_code
        from role_permissions
        where role_id = $1
        order by permission_code
        "#,
        id
    )
    .fetch_all(&mut *transaction)
    .await?;

    let updated = sqlx::query_as!(
        RoleRow,
        r#"
        update roles
        set name = $2
        where id = $1
        returning id, key, name, created_at as "created_at: DateTime<Utc>"
        "#,
        id,
        draft.name
    )
    .fetch_one(&mut *transaction)
    .await;
    let row = map_unique_conflict(updated)?;

    replace_permissions(&mut transaction, id, &draft.permissions).await?;
    if !owner_keeps_roles_manage(&mut transaction).await? {
        return Err(RoleError::ProtectedOwner);
    }
    if !roles_manage_holder_exists(&mut transaction).await? {
        return Err(RoleError::LastAdminRequired);
    }

    let role = role_from_permissions(row, &draft.permissions);
    transaction.commit().await?;
    Ok(RoleUpdate {
        role,
        previous_name: existing.name,
        previous_permissions,
    })
}

pub async fn delete_role(pool: &PgPool, id: Uuid) -> Result<DeletedRole, RoleError> {
    let mut transaction = pool.begin().await?;
    lock_role_mutations(&mut transaction).await?;

    let existing = sqlx::query_as!(
        RoleRow,
        r#"
        select id, key, name, created_at as "created_at: DateTime<Utc>"
        from roles
        where id = $1
        for update
        "#,
        id
    )
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or(RoleError::NotFound)?;
    if existing.key.is_some() {
        return Err(RoleError::BuiltinRole);
    }

    let in_use = sqlx::query_scalar!(
        r#"
        select exists (
            select 1
            from user_roles
            where role_id = $1
        ) as "in_use!"
        "#,
        id
    )
    .fetch_one(&mut *transaction)
    .await?;
    if in_use {
        return Err(RoleError::InUse);
    }

    let previous_permissions = sqlx::query_scalar!(
        r#"
        select permission_code
        from role_permissions
        where role_id = $1
        order by permission_code
        "#,
        id
    )
    .fetch_all(&mut *transaction)
    .await?;

    sqlx::query!("delete from roles where id = $1", id)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await?;
    Ok(DeletedRole {
        id,
        name: existing.name,
        permissions: previous_permissions,
    })
}

async fn lock_role_mutations(
    transaction: &mut Transaction<'_, Postgres>,
) -> Result<(), sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select completed_at as "completed_at: DateTime<Utc>"
        from instance_setup
        where singleton = true
        for update
        "#
    )
    .fetch_one(&mut **transaction)
    .await?;
    Ok(())
}

async fn replace_permissions(
    transaction: &mut Transaction<'_, Postgres>,
    role_id: Uuid,
    permissions: &[Permission],
) -> Result<(), sqlx::Error> {
    sqlx::query!("delete from role_permissions where role_id = $1", role_id)
        .execute(&mut **transaction)
        .await?;
    for permission in permissions {
        sqlx::query!(
            r#"
            insert into role_permissions (role_id, permission_code)
            values ($1, $2)
            "#,
            role_id,
            permission.code()
        )
        .execute(&mut **transaction)
        .await?;
    }
    Ok(())
}

async fn owner_keeps_roles_manage(
    transaction: &mut Transaction<'_, Postgres>,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select (
            s.owner_user_id is null
            or exists (
                select 1
                from user_roles ur
                join role_permissions rp on rp.role_id = ur.role_id
                where ur.user_id = s.owner_user_id
                  and rp.permission_code = 'roles:manage'
            )
        ) as "keeps!"
        from instance_setup s
        where s.singleton = true
        "#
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
