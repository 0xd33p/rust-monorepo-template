use axum::{extract::State, http::StatusCode};
use serde::Deserialize;

use super::issue::{issue_and_send, log_issue_failure};
use crate::{
    error::AppError,
    extract::ApiJson,
    features::{
        auth::{user, validation},
        monitoring::TemplateDatabaseOperation,
    },
    state::AppState,
};

#[derive(Deserialize)]
pub(super) struct ResendVerificationRequest {
    #[serde(default)]
    email: Option<serde_json::Value>,
}

pub(super) async fn resend_verification(
    State(state): State<AppState>,
    ApiJson(payload): ApiJson<ResendVerificationRequest>,
) -> Result<StatusCode, AppError> {
    let email = payload
        .email
        .and_then(|value| value.as_str().map(str::to_owned))
        .and_then(|raw| validation::normalize_email(&raw))
        .ok_or_else(|| AppError::validation_error("email"))?;
    let mail = state
        .mail
        .clone()
        .ok_or_else(AppError::service_unavailable)?;

    let user = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthUserLookup,
            user::find_by_email(&state.pool, &email),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to look up user for verification resend");
            AppError::internal()
        })?;
    let Some(user) = user else {
        return Ok(StatusCode::NO_CONTENT);
    };
    if user.is_email_verified() {
        return Ok(StatusCode::NO_CONTENT);
    }

    issue_and_send(&state, &user, mail).await.map_err(|error| {
        log_issue_failure(&error);
        AppError::internal()
    })?;
    Ok(StatusCode::NO_CONTENT)
}
