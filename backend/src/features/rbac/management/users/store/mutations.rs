use sqlx::PgPool;
use uuid::Uuid;

use super::{
    UserRoleError, UserRolesUpdate, UserSummary, begin_user_change, ensure_roles_exist,
    fetch_role_ids, roles_grant_manage, roles_manage_holder_exists,
};

pub async fn replace_user_roles(
    pool: &PgPool,
    user_id: Uuid,
    role_ids: Vec<Uuid>,
) -> Result<UserRolesUpdate, UserRoleError> {
    let (mut transaction, owner_user_id, user) = begin_user_change(pool, user_id).await?;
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

pub async fn reject_owner_deletion(pool: &PgPool, user_id: Uuid) -> Result<(), UserRoleError> {
    let (transaction, owner_user_id, _user) = begin_user_change(pool, user_id).await?;
    transaction.rollback().await?;
    if owner_user_id == Some(user_id) {
        Err(UserRoleError::ProtectedOwner)
    } else {
        Err(UserRoleError::NotFound)
    }
}
