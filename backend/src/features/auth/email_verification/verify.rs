use axum::{extract::State, http::StatusCode};
use serde::Deserialize;
use sqlx::PgPool;

use super::token::{hash_token, is_well_formed};
use crate::{
    error::AppError, extract::ApiJson, features::monitoring::TemplateDatabaseOperation,
    state::AppState,
};

#[derive(Deserialize)]
pub(super) struct VerifyEmailRequest {
    #[serde(default)]
    token: Option<serde_json::Value>,
}

pub(super) async fn verify_email(
    State(state): State<AppState>,
    ApiJson(payload): ApiJson<VerifyEmailRequest>,
) -> Result<StatusCode, AppError> {
    let token = payload
        .token
        .and_then(|value| value.as_str().map(str::to_owned))
        .filter(|token| is_well_formed(token))
        .ok_or_else(|| AppError::validation_error("token"))?;
    let token_hash = hash_token(&token);
    let verified = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthEmailVerificationVerify,
            consume_token(&state.pool, &token_hash),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to verify email");
            AppError::internal()
        })?;
    if !verified {
        return Err(AppError::invalid_verification_token());
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn consume_token(pool: &PgPool, token_hash: &str) -> Result<bool, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let user_id = sqlx::query_scalar!(
        r#"
        delete from email_verification_tokens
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
        set email_verified_at = coalesce(email_verified_at, now())
        where id = $1
        "#,
        user_id
    )
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() != 1 {
        tx.rollback().await?;
        return Ok(false);
    }
    tx.commit().await?;
    Ok(true)
}
