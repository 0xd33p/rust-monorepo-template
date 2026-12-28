use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{get, put},
};
use serde::Deserialize;
use uuid::Uuid;

use super::{AdminPermissionUser, RolesManage};
use crate::{
    error::AppError, extract::ApiJson, features::monitoring::TemplateDatabaseOperation,
    state::AppState,
};

mod store;
mod users;
mod validation;

use store::{DeletedRole, PermissionEntry, Role, RoleError, RoleUpdate};

#[derive(Deserialize)]
struct RoleRequest {
    name: String,
    permissions: Vec<String>,
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/permissions", get(list_permissions))
        .route("/roles", get(list_roles).post(create_role))
        .route("/roles/{id}", put(update_role).delete(remove_role))
        .merge(users::routes())
}

async fn list_permissions(
    _permission: AdminPermissionUser<RolesManage>,
    State(state): State<AppState>,
) -> Result<Json<Vec<PermissionEntry>>, AppError> {
    let permissions = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::RbacPermissionList,
            store::list_permissions(&state.pool),
        )
        .await
        .map_err(|error| internal(error, "list permissions"))?;
    Ok(Json(permissions))
}

async fn list_roles(
    _permission: AdminPermissionUser<RolesManage>,
    State(state): State<AppState>,
) -> Result<Json<Vec<Role>>, AppError> {
    let roles = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::RbacRoleList,
            store::list_roles(&state.pool),
        )
        .await
        .map_err(|error| internal(error, "list roles"))?;
    Ok(Json(roles))
}

async fn create_role(
    _permission: AdminPermissionUser<RolesManage>,
    State(state): State<AppState>,
    ApiJson(payload): ApiJson<RoleRequest>,
) -> Result<(StatusCode, Json<Role>), AppError> {
    let valid = validation::validate_role(payload.name, payload.permissions)
        .map_err(AppError::validation_error)?;
    let role = state
        .monitoring
        .time_database_operation_with_error_check(
            TemplateDatabaseOperation::RbacRoleCreate,
            store::create_role(&state.pool, valid),
            RoleError::is_database_error,
        )
        .await
        .map_err(role_error)?;
    log_role_created(&role);
    Ok((StatusCode::CREATED, Json(role)))
}

async fn update_role(
    _permission: AdminPermissionUser<RolesManage>,
    State(state): State<AppState>,
    Path(id): Path<String>,
    ApiJson(payload): ApiJson<RoleRequest>,
) -> Result<Json<Role>, AppError> {
    let id = Uuid::parse_str(&id).map_err(|_| AppError::bad_request())?;
    let valid = validation::validate_role(payload.name, payload.permissions)
        .map_err(AppError::validation_error)?;
    let update = state
        .monitoring
        .time_database_operation_with_error_check(
            TemplateDatabaseOperation::RbacRoleUpdate,
            store::update_role(&state.pool, id, valid),
            RoleError::is_database_error,
        )
        .await
        .map_err(role_error)?;
    log_role_update(&update);
    Ok(Json(update.role))
}

async fn remove_role(
    _permission: AdminPermissionUser<RolesManage>,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let id = Uuid::parse_str(&id).map_err(|_| AppError::bad_request())?;
    let deleted = state
        .monitoring
        .time_database_operation_with_error_check(
            TemplateDatabaseOperation::RbacRoleDelete,
            store::delete_role(&state.pool, id),
            RoleError::is_database_error,
        )
        .await
        .map_err(role_error)?;
    log_role_deleted(&deleted);
    Ok(StatusCode::NO_CONTENT)
}

fn log_role_created(role: &Role) {
    tracing::info!(
        role_id = %role.id,
        role_name = %role.name,
        "role created"
    );
    log_permissions_granted(role.id, &role.permissions);
}

fn log_role_update(update: &RoleUpdate) {
    tracing::info!(
        role_id = %update.role.id,
        role_name = %update.role.name,
        previous_name = %update.previous_name,
        "role updated"
    );
    let granted: Vec<String> = update
        .role
        .permissions
        .iter()
        .filter(|permission| !update.previous_permissions.contains(permission))
        .cloned()
        .collect();
    let revoked: Vec<String> = update
        .previous_permissions
        .iter()
        .filter(|permission| !update.role.permissions.contains(permission))
        .cloned()
        .collect();
    log_permissions_granted(update.role.id, &granted);
    log_permissions_revoked(update.role.id, &revoked);
}

fn log_role_deleted(deleted: &DeletedRole) {
    tracing::info!(
        role_id = %deleted.id,
        role_name = %deleted.name,
        "role deleted"
    );
    log_permissions_revoked(deleted.id, &deleted.permissions);
}

fn log_permissions_granted(role_id: Uuid, permissions: &[String]) {
    for permission in permissions {
        tracing::info!(
            role_id = %role_id,
            permission_code = %permission,
            "role permission granted"
        );
    }
}

fn log_permissions_revoked(role_id: Uuid, permissions: &[String]) {
    for permission in permissions {
        tracing::info!(
            role_id = %role_id,
            permission_code = %permission,
            "role permission revoked"
        );
    }
}

fn role_error(error: RoleError) -> AppError {
    match error {
        RoleError::NotFound => AppError::not_found(),
        RoleError::BuiltinRole => {
            tracing::warn!("role mutation rejected for built-in role");
            AppError::builtin_role_immutable()
        }
        RoleError::InUse => {
            tracing::warn!("role deletion rejected while assigned to a user");
            AppError::role_in_use()
        }
        RoleError::NameTaken => AppError::role_name_taken(),
        RoleError::ProtectedOwner => {
            tracing::warn!("role mutation rejected for the protected owner");
            AppError::protected_owner()
        }
        RoleError::LastAdminRequired => {
            tracing::warn!(
                "role mutation rejected because it would remove the last roles:manage holder"
            );
            AppError::last_admin_required()
        }
        RoleError::Database(error) => internal(error, "mutate role"),
    }
}

fn internal(error: sqlx::Error, action: &str) -> AppError {
    tracing::error!(error = %error, action, "role management query failed");
    AppError::internal()
}
