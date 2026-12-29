use axum::{
    extract::{FromRequestParts, State},
    http::{StatusCode, request::Parts},
};
use axum_login::AuthSession;
use serde::Deserialize;
use sqlx::PgPool;
use tower_sessions::Session;

use super::{AuthBackend, User, hash_password, password, session, throttle};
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

    if !verify_off_thread(payload.current_password, user.password_hash.clone()).await? {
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
            update_password(&state.pool, user.id, &password_hash),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to change password");
            AppError::internal()
        })?;
    session::update_password_version(&session, password_version).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn verify_off_thread(password: String, hash: String) -> Result<bool, AppError> {
    tokio::task::spawn_blocking(move || password::verify(&password, &hash))
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "password verification task failed");
            AppError::internal()
        })
}

async fn update_password(
    pool: &PgPool,
    user_id: uuid::Uuid,
    password_hash: &str,
) -> Result<i32, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let password_version = sqlx::query_scalar!(
        r#"
        update users
        set password_hash = $2, password_version = password_version + 1
        where id = $1
        returning password_version
        "#,
        user_id,
        password_hash
    )
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query!(
        "delete from password_reset_tokens where user_id = $1",
        user_id
    )
    .execute(&mut *tx)
    .await?;
    throttle::clear_failures(&mut *tx, user_id).await?;
    tx.commit().await?;
    Ok(password_version)
}
