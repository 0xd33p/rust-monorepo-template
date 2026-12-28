use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    middleware,
    routing::{get, post},
};
use axum_login::AuthSession;
use serde::Deserialize;
use tower_sessions::Session;

use crate::{
    error::AppError,
    extract::ApiJson,
    features::{
        monitoring::{AuthEvent, DatabaseOperation},
        rbac,
    },
    state::AppState,
};

mod backend;
pub mod password;
pub mod session;
pub mod throttle;
mod user;
pub(crate) mod validation;

pub use backend::AuthBackend;
pub(crate) use user::{CurrentUserResponse, User, UserResponse, insert_user};

use backend::{BackendError, Credentials};
use user::insert;

#[derive(Deserialize)]
struct RegisterRequest {
    email: String,
    password: String,
}

#[derive(Deserialize)]
struct LoginRequest {
    email: String,
    password: String,
}

pub fn routes(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/me", get(me))
        .route("/auth/logout", post(logout))
        .layer(middleware::from_fn_with_state(state, throttle::limit_by_ip))
}

async fn register(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
    ApiJson(payload): ApiJson<RegisterRequest>,
) -> Result<(StatusCode, Json<UserResponse>), AppError> {
    let email = validation::normalize_email(&payload.email)
        .ok_or_else(|| AppError::validation_error("email"))?;
    password::validate(&payload.password).map_err(|_| AppError::validation_error("password"))?;

    let password_hash = hash_password(payload.password).await?;

    let user = match state
        .monitoring
        .time_database_operation_with_error_check(
            DatabaseOperation::AuthRegister,
            insert(&state.pool, &email, &password_hash),
            |error| !is_unique_violation(error),
        )
        .await
    {
        Ok(user) => user,
        Err(error) if is_unique_violation(&error) => return Err(AppError::email_taken()),
        Err(error) => {
            tracing::error!(error = %error, "failed to create user");
            return Err(AppError::internal());
        }
    };

    session::establish(
        &auth_session,
        &session,
        &user,
        state.session_idle_timeout,
        state.session_absolute_timeout,
    )
    .await?;

    state.monitoring.record_auth_event(AuthEvent::Registration);
    Ok((StatusCode::CREATED, Json(user.into())))
}

async fn login(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
    ApiJson(payload): ApiJson<LoginRequest>,
) -> Result<(StatusCode, Json<UserResponse>), AppError> {
    let credentials = Credentials {
        email: payload.email,
        password: payload.password,
    };
    let user = match auth_session.authenticate(credentials).await {
        Ok(Some(user)) => user,
        Ok(None) => {
            state.monitoring.record_auth_event(AuthEvent::SignInFailure);
            return Err(AppError::invalid_credentials());
        }
        Err(axum_login::Error::Backend(BackendError::RateLimited)) => {
            state.monitoring.record_auth_event(AuthEvent::SignInLockout);
            return Err(AppError::rate_limited());
        }
        Err(error) => {
            tracing::error!(error = %error, "sign-in failed");
            return Err(AppError::internal());
        }
    };

    session::establish(
        &auth_session,
        &session,
        &user,
        state.session_idle_timeout,
        state.session_absolute_timeout,
    )
    .await?;

    state.monitoring.record_auth_event(AuthEvent::SignInSuccess);
    Ok((StatusCode::OK, Json(user.into())))
}

async fn me(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
) -> Result<Json<CurrentUserResponse>, AppError> {
    let user = auth_session
        .user()
        .await
        .ok_or_else(AppError::unauthorized)?;
    let permissions = state
        .monitoring
        .time_database_operation(
            DatabaseOperation::RbacEffectivePermissions,
            rbac::effective_permissions(&state.pool, user.id),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to load effective permissions");
            AppError::internal()
        })?;
    Ok(Json(CurrentUserResponse::new(user, permissions)))
}

async fn logout(auth_session: AuthSession<AuthBackend>) -> Result<StatusCode, AppError> {
    if auth_session.user().await.is_none() {
        return Err(AppError::unauthorized());
    }

    auth_session.logout().await.map_err(|error| {
        tracing::error!(error = %error, "failed to revoke session");
        AppError::internal()
    })?;

    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn hash_password(password: String) -> Result<String, AppError> {
    tokio::task::spawn_blocking(move || password::hash(&password))
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "password hashing task failed");
            AppError::internal()
        })?
        .map_err(|error| {
            tracing::error!(error = %error, "password hashing failed");
            AppError::internal()
        })
}

pub(crate) fn is_unique_violation(error: &sqlx::Error) -> bool {
    error
        .as_database_error()
        .is_some_and(|database_error| database_error.is_unique_violation())
}
