use axum::{
    extract::{FromRequestParts, State},
    http::{StatusCode, request::Parts},
};
use axum_login::AuthSession;
use serde::Deserialize;
use tower_sessions::Session;

use super::{AuthBackend, User, hash_password, password, password_update, session, throttle};
use crate::{
    error::AppError, extract::ApiJson, features::monitoring::TemplateDatabaseOperation,
    state::AppState,
};

#[derive(Deserialize)]
pub(super) struct ChangePasswordRequest {
    current_password: String,
    new_password: String,
}

pub(super) struct SignedInUser(pub User);

impl FromRequestParts<AppState> for SignedInUser {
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
        Ok(Self(user))
    }
}

pub(super) async fn change_password(
    SignedInUser(user): SignedInUser,
    State(state): State<AppState>,
    session: Session,
    ApiJson(payload): ApiJson<ChangePasswordRequest>,
) -> Result<StatusCode, AppError> {
    password::validate(&payload.new_password)
        .map_err(|_| AppError::validation_error("new_password"))?;

    let locked = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthThrottleCheck,
            throttle::is_locked(&state.pool, user.id),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to check password change lockout");
            AppError::internal()
        })?;
    if locked {
        return Err(AppError::rate_limited());
    }

    let password_matches =
        password::verify_off_thread(payload.current_password, user.password_hash.clone())
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "password verification task failed");
                AppError::internal()
            })?;
    if !password_matches {
        state
            .monitoring
            .time_database_operation(
                TemplateDatabaseOperation::AuthThrottleRecord,
                throttle::record_failure(
                    &state.pool,
                    user.id,
                    state.throttle.login_max_failures,
                    state.throttle.login_lockout,
                ),
            )
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "failed to record password change failure");
                AppError::internal()
            })?;
        return Err(AppError::invalid_current_password());
    }

    let password_hash = hash_password(payload.new_password).await?;
    let password_version = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthPasswordChange,
            password_update::update_password(&state.pool, user.id, &password_hash),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to change password");
            AppError::internal()
        })?;
    session::update_password_version(&session, password_version).await?;
    Ok(StatusCode::NO_CONTENT)
}
