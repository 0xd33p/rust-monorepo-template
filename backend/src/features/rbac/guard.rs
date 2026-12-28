use std::marker::PhantomData;

use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_login::AuthSession;
use sqlx::PgPool;
use tower_sessions::Session;
use uuid::Uuid;

use super::Permission;
use crate::{
    error::AppError,
    features::{
        auth::{AuthBackend, User, session as auth_session_scope},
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
        Ok(Self {
            user: authorize::<M>(parts, state, false).await?,
            marker: PhantomData,
        })
    }
}

pub struct AdminPermissionUser<M: RequiredPermission> {
    user: User,
    marker: PhantomData<M>,
}

impl<M: RequiredPermission> AdminPermissionUser<M> {
    pub fn into_user_id(self) -> Uuid {
        self.user.id
    }
}

impl<M: RequiredPermission> FromRequestParts<AppState> for AdminPermissionUser<M> {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Ok(Self {
            user: authorize::<M>(parts, state, true).await?,
            marker: PhantomData,
        })
    }
}

async fn authorize<M: RequiredPermission>(
    parts: &mut Parts,
    state: &AppState,
    require_admin_scope: bool,
) -> Result<User, AppError> {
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
    if require_admin_scope {
        let session = Session::from_request_parts(parts, state)
            .await
            .map_err(|_| AppError::internal())?;
        if !auth_session_scope::has_admin_scope(&session).await? {
            return Err(AppError::unauthorized());
        }
    }
    Ok(user)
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
