use axum::{
    Json, Router,
    extract::State,
    http::{StatusCode, header},
    middleware,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use axum_login::AuthSession;
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use tower_sessions::Session;

use crate::{
    config::SetupToken,
    error::AppError,
    extract::ApiJson,
    features::{
        auth::{self, AuthBackend, UserResponse},
        monitoring::{AuthEvent, DatabaseOperation, Monitoring},
    },
    state::AppState,
};

mod store;
mod token;

use store::CompleteSetupError;
pub(crate) use store::{GrantAdminError, grant_admin, setup_phase};

#[derive(Serialize)]
struct SetupStatusResponse {
    required: bool,
    token_configured: bool,
}

#[derive(Deserialize)]
struct SetupAdminRequest {
    #[serde(default)]
    token: String,
    email: String,
    password: String,
}

pub fn routes(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/setup/status", get(status))
        .route("/setup/admin", post(create_admin))
        .layer(middleware::from_fn_with_state(
            state,
            auth::throttle::limit_by_ip,
        ))
}

pub async fn warn_on_startup(
    pool: &PgPool,
    setup_token: Option<&SetupToken>,
    monitoring: &Monitoring,
) -> Result<(), sqlx::Error> {
    let completed = monitoring
        .time_database_operation(DatabaseOperation::SetupStatus, store::completed_at(pool))
        .await?;
    if completed.is_none() && setup_token.is_none() {
        tracing::warn!(
            "setup is pending and SETUP_TOKEN is not configured; admin onboarding is unavailable"
        );
    } else if completed.is_some() && setup_token.is_some() {
        tracing::warn!(
            "setup is complete but SETUP_TOKEN is still configured; remove it from the environment"
        );
    }
    Ok(())
}

async fn status(State(state): State<AppState>) -> Result<Response, AppError> {
    let completed = state
        .monitoring
        .time_database_operation(
            DatabaseOperation::SetupStatus,
            store::completed_at(&state.pool),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to read setup state");
            AppError::internal()
        })?;
    let body = Json(SetupStatusResponse {
        required: completed.is_none(),
        token_configured: state.setup_token.is_some(),
    });
    Ok(([(header::CACHE_CONTROL, "no-store")], body).into_response())
}

async fn create_admin(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
    ApiJson(payload): ApiJson<SetupAdminRequest>,
) -> Result<(StatusCode, Json<UserResponse>), AppError> {
    let completed = state
        .monitoring
        .time_database_operation(
            DatabaseOperation::SetupStatus,
            store::completed_at(&state.pool),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to read setup state");
            AppError::internal()
        })?;
    if completed.is_some() {
        return Err(AppError::setup_completed());
    }

    let Some(expected_token) = state.setup_token.as_ref().map(SetupToken::as_str) else {
        tracing::warn!("setup requested while unavailable");
        return Err(AppError::setup_unavailable());
    };

    if !token::constant_time_eq(payload.token.as_bytes(), expected_token.as_bytes()) {
        tracing::warn!("setup rejected an invalid token");
        return Err(AppError::invalid_setup_token());
    }

    let email = auth::validation::normalize_email(&payload.email)
        .ok_or_else(|| AppError::validation_error("email"))?;
    auth::password::validate(&payload.password)
        .map_err(|_| AppError::validation_error("password"))?;

    let password_hash = auth::hash_password(payload.password).await?;

    let user = match state
        .monitoring
        .time_database_operation_with_error_check(
            DatabaseOperation::SetupComplete,
            store::complete(&state.pool, &email, &password_hash),
            CompleteSetupError::is_database_error,
        )
        .await
    {
        Ok(user) => user,
        Err(CompleteSetupError::Completed) => return Err(AppError::setup_completed()),
        Err(CompleteSetupError::EmailTaken) => return Err(AppError::email_taken()),
        Err(CompleteSetupError::Database(error)) => {
            tracing::error!(error = %error, "failed to complete setup");
            return Err(AppError::internal());
        }
    };

    tracing::info!(user_id = %user.id, "setup completed");

    auth::session::establish(
        &auth_session,
        &session,
        &user,
        state.session_idle_timeout,
        state.session_absolute_timeout,
    )
    .await?;

    state
        .monitoring
        .record_auth_event(AuthEvent::SetupCompleted);
    Ok((StatusCode::CREATED, Json(user.into())))
}
