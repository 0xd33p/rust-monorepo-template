use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{delete, get, put},
};
use serde::Deserialize;
use uuid::Uuid;

use super::validation;
use crate::{
    error::AppError,
    extract::ApiJson,
    features::rbac::{PermissionUser, RolesManage},
    state::AppState,
};

mod store;

use store::{UserRoleError, UserSummary};

#[derive(Deserialize)]
struct UserSearchQuery {
    email: Option<String>,
}

#[derive(Deserialize)]
struct UserRolesRequest {
    #[serde(alias = "roles")]
    role_ids: Vec<String>,
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/users", get(search_users))
        .route("/users/{id}", delete(delete_user))
        .route("/users/{id}/roles", put(replace_user_roles))
}

async fn search_users(
    _permission: PermissionUser<RolesManage>,
    State(state): State<AppState>,
    Query(query): Query<UserSearchQuery>,
) -> Result<Json<Vec<UserSummary>>, AppError> {
    let email = validation::validate_user_search(query.email.unwrap_or_default())
        .map_err(AppError::validation_error)?;
    let users = store::search_users(&state.pool, &email)
        .await
        .map_err(|error| internal(error, "search users"))?;
    Ok(Json(users))
}

async fn replace_user_roles(
    _permission: PermissionUser<RolesManage>,
    State(state): State<AppState>,
    Path(id): Path<String>,
    ApiJson(payload): ApiJson<UserRolesRequest>,
) -> Result<Json<UserSummary>, AppError> {
    let user_id = Uuid::parse_str(&id).map_err(|_| AppError::bad_request())?;
    let role_ids =
        validation::validate_role_ids(payload.role_ids).map_err(AppError::validation_error)?;
    let update = store::replace_user_roles(&state.pool, user_id, role_ids)
        .await
        .map_err(user_role_error)?;
    log_roles_replaced(&update);
    Ok(Json(update.user))
}

async fn delete_user(
    _permission: PermissionUser<RolesManage>,
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let user_id = Uuid::parse_str(&id).map_err(|_| AppError::bad_request())?;
    let deleted = store::delete_user(&state.pool, user_id)
        .await
        .map_err(user_role_error)?;
    tracing::info!(
        user_id = %deleted.id,
        "user deleted"
    );
    for role_id in &deleted.role_ids {
        tracing::info!(
            user_id = %deleted.id,
            role_id = %role_id,
            "user role revoked"
        );
    }
    Ok(StatusCode::NO_CONTENT)
}

fn log_roles_replaced(update: &store::UserRolesUpdate) {
    tracing::info!(
        user_id = %update.user.id,
        "user roles replaced"
    );
    for role_id in &update.user.role_ids {
        if !update.previous_role_ids.contains(role_id) {
            tracing::info!(
                user_id = %update.user.id,
                role_id = %role_id,
                "user role granted"
            );
        }
    }
    for role_id in &update.previous_role_ids {
        if !update.user.role_ids.contains(role_id) {
            tracing::info!(
                user_id = %update.user.id,
                role_id = %role_id,
                "user role revoked"
            );
        }
    }
}

fn user_role_error(error: UserRoleError) -> AppError {
    match error {
        UserRoleError::NotFound => AppError::not_found(),
        UserRoleError::ProtectedOwner => {
            tracing::warn!("user role change rejected for the protected owner");
            AppError::protected_owner()
        }
        UserRoleError::LastAdminRequired => {
            tracing::warn!(
                "user role change rejected because it would remove the last roles:manage holder"
            );
            AppError::last_admin_required()
        }
        UserRoleError::Database(error) => internal(error, "change user roles"),
    }
}

fn internal(error: sqlx::Error, action: &str) -> AppError {
    tracing::error!(error = %error, action, "user management query failed");
    AppError::internal()
}
