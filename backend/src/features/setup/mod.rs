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
use tower_sessions::Session;

use crate::{
    error::AppError,
    extract::ApiJson,
    features::{
        auth::{self, AuthBackend, UserResponse},
        monitoring::{AuthEvent, TemplateDatabaseOperation},
    },
    state::AppState,
};

mod store;

use store::CompleteSetupError;
pub(crate) use store::{GrantAdminError, grant_admin, setup_phase};

#[derive(Serialize)]
struct SetupStatusResponse {
    required: bool,
}

#[derive(Deserialize)]
struct SetupAdminRequest {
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

async fn status(State(state): State<AppState>) -> Result<Response, AppError> {
    let completed = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::SetupStatus,
            store::completed_at(&state.pool),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to read setup state");
            AppError::internal()
        })?;
    let body = Json(SetupStatusResponse {
        required: completed.is_none(),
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
            TemplateDatabaseOperation::SetupStatus,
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

    let email = auth::validation::normalize_email(&payload.email)
        .ok_or_else(|| AppError::validation_error("email"))?;
    auth::password::validate(&payload.password)
        .map_err(|_| AppError::validation_error("password"))?;

    let password_hash = auth::hash_password(payload.password).await?;

    let user = match state
        .monitoring
        .time_database_operation_with_error_check(
            TemplateDatabaseOperation::SetupComplete,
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
