use axum::{extract::State, http::StatusCode};
use serde::Deserialize;
use sqlx::PgPool;

use super::hash_token;
use crate::{
    error::AppError,
    extract::ApiJson,
    features::{
        auth::{hash_password, password, throttle},
        monitoring::TemplateDatabaseOperation,
    },
    state::AppState,
};

#[derive(Deserialize)]
pub(super) struct ResetPasswordRequest {
    token: String,
    new_password: String,
}

pub(super) async fn reset_password(
    State(state): State<AppState>,
    ApiJson(payload): ApiJson<ResetPasswordRequest>,
) -> Result<StatusCode, AppError> {
    password::validate(&payload.new_password)
        .map_err(|_| AppError::validation_error("new_password"))?;
    let password_hash = hash_password(payload.new_password).await?;
    let token_hash = hash_token(&payload.token);
    let reset = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthPasswordReset,
            consume_reset_token(&state.pool, &token_hash, &password_hash),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to reset password");
            AppError::internal()
        })?;
    if !reset {
        return Err(AppError::invalid_reset_token());
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn consume_reset_token(
    pool: &PgPool,
    token_hash: &str,
    password_hash: &str,
) -> Result<bool, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let user_id = sqlx::query_scalar!(
        r#"
        delete from password_reset_tokens
        where token_hash = $1 and expires_at > now()
        returning user_id
        "#,
        token_hash
    )
    .fetch_optional(&mut *tx)
    .await?;
    let Some(user_id) = user_id else {
        tx.rollback().await?;
        return Ok(false);
    };
    let updated = sqlx::query!(
        r#"
        update users
        set password_hash = $2, password_version = password_version + 1
        where id = $1
        "#,
        user_id,
        password_hash
    )
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() != 1 {
        tx.rollback().await?;
        return Ok(false);
    }
    sqlx::query!(
        "delete from password_reset_tokens where user_id = $1",
        user_id
    )
    .execute(&mut *tx)
    .await?;
    throttle::clear_failures(&mut *tx, user_id).await?;
    tx.commit().await?;
    Ok(true)
}
