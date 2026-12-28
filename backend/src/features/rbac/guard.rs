use std::marker::PhantomData;

use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_login::AuthSession;
use sqlx::PgPool;
use uuid::Uuid;

use super::Permission;
use crate::{
    error::AppError,
    features::{
        auth::{AuthBackend, User},
        monitoring::DatabaseOperation,
    },
    state::AppState,
};

pub trait RequiredPermission {
    const PERMISSION: Permission;
}

pub struct MonitoringRead;
pub struct NotesCreate;
pub struct NotesRead;
pub struct NotesDelete;
pub struct RolesManage;

impl RequiredPermission for MonitoringRead {
    const PERMISSION: Permission = Permission::MonitoringRead;
}

impl RequiredPermission for NotesCreate {
    const PERMISSION: Permission = Permission::NotesCreate;
}

impl RequiredPermission for NotesRead {
    const PERMISSION: Permission = Permission::NotesRead;
}

impl RequiredPermission for NotesDelete {
    const PERMISSION: Permission = Permission::NotesDelete;
}

impl RequiredPermission for RolesManage {
    const PERMISSION: Permission = Permission::RolesManage;
}

pub struct PermissionUser<M: RequiredPermission> {
    user: User,
    marker: PhantomData<M>,
}

impl<M: RequiredPermission> PermissionUser<M> {
    pub fn into_user_id(self) -> Uuid {
        self.user.id
    }
}

impl<M: RequiredPermission> FromRequestParts<AppState> for PermissionUser<M> {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_session = AuthSession::<AuthBackend>::from_request_parts(parts, state)
            .await
            .map_err(|_| AppError::internal())?;
        let user = auth_session
            .user()
            .await
            .ok_or_else(AppError::unauthorized)?;
        let allowed = state
            .monitoring
            .time_database_operation(
                DatabaseOperation::RbacPermissionCheck,
                has_permission(&state.pool, user.id, M::PERMISSION),
            )
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "permission check failed");
                AppError::internal()
            })?;
        if !allowed {
            return Err(AppError::forbidden());
        }
        Ok(Self {
            user,
            marker: PhantomData,
        })
    }
}

async fn has_permission(
    pool: &PgPool,
    user_id: Uuid,
    permission: Permission,
) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar!(
        r#"
        select exists (
            select 1
            from user_roles ur
            join role_permissions rp on rp.role_id = ur.role_id
            where ur.user_id = $1 and rp.permission_code = $2
        ) as "allowed!"
        "#,
        user_id,
        permission.code()
    )
    .fetch_one(pool)
    .await
}
