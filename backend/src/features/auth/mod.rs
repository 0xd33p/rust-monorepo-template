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
        monitoring::{AuthEvent, TemplateDatabaseOperation},
        rbac::{self, TemplatePermission},
    },
    state::AppState,
};

mod backend;
pub mod email_verification;
pub mod password;
mod password_change;
pub mod password_reset;
mod password_update;
pub mod session;
pub mod throttle;
mod token;
mod user;
pub(crate) mod validation;

pub use backend::AuthBackend;
pub(crate) use user::{CurrentUserResponse, User, UserResponse, insert_verified_user};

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
        .route(
            "/admin/session",
            get(admin_session).post(admin_login).delete(admin_logout),
        )
        .route(
            "/auth/password/change",
            post(password_change::change_password),
        )
        .merge(password_reset::routes())
        .merge(email_verification::routes())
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
            TemplateDatabaseOperation::AuthRegister,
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

    email_verification::issue_after_registration(&state, &user).await;
    state.monitoring.record_auth_event(AuthEvent::Registration);
    Ok((StatusCode::CREATED, Json(user.into())))
}

async fn login(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
    ApiJson(payload): ApiJson<LoginRequest>,
) -> Result<(StatusCode, Json<UserResponse>), AppError> {
    let user =
        authenticate_credentials(&state, &auth_session, payload.email, payload.password).await?;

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

async fn admin_login(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
    ApiJson(payload): ApiJson<LoginRequest>,
) -> Result<Json<CurrentUserResponse>, AppError> {
    let user =
        authenticate_credentials(&state, &auth_session, payload.email, payload.password).await?;
    let permissions = load_permissions(&state, user.id).await?;
    if !can_access_admin(&permissions) {
        return Err(AppError::forbidden());
    }

    session::establish_admin(
        &auth_session,
        &session,
        &user,
        state.session_idle_timeout,
        state.session_absolute_timeout,
    )
    .await?;

    state.monitoring.record_auth_event(AuthEvent::SignInSuccess);
    Ok(Json(CurrentUserResponse::new(user, permissions)))
}

async fn admin_session(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
) -> Result<Json<CurrentUserResponse>, AppError> {
    let user = auth_session
        .user()
        .await
        .ok_or_else(AppError::unauthorized)?;
    if !session::has_admin_scope(&session).await? {
        return Err(AppError::unauthorized());
    }
    let permissions = load_permissions(&state, user.id).await?;
    if !can_access_admin(&permissions) {
        return Err(AppError::forbidden());
    }
    Ok(Json(CurrentUserResponse::new(user, permissions)))
}

async fn admin_logout(
    auth_session: AuthSession<AuthBackend>,
    session: Session,
) -> Result<StatusCode, AppError> {
    if auth_session.user().await.is_none() {
        return Err(AppError::unauthorized());
    }
    if !session::has_admin_scope(&session).await? {
        return Err(AppError::unauthorized());
    }
    session::clear_admin_scope(&session).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn me(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
) -> Result<Json<CurrentUserResponse>, AppError> {
    let user = auth_session
        .user()
        .await
        .ok_or_else(AppError::unauthorized)?;
    let permissions = load_permissions(&state, user.id).await?;
    Ok(Json(CurrentUserResponse::new(user, permissions)))
}

async fn authenticate_credentials(
    state: &AppState,
    auth_session: &AuthSession<AuthBackend>,
    email: String,
    password: String,
) -> Result<User, AppError> {
    let credentials = Credentials { email, password };
    match auth_session.authenticate(credentials).await {
        Ok(Some(user)) => Ok(user),
        Ok(None) => {
            state.monitoring.record_auth_event(AuthEvent::SignInFailure);
            Err(AppError::invalid_credentials())
        }
        Err(axum_login::Error::Backend(BackendError::RateLimited)) => {
            state.monitoring.record_auth_event(AuthEvent::SignInLockout);
            Err(AppError::rate_limited())
        }
        Err(error) => {
            tracing::error!(error = %error, "sign-in failed");
            Err(AppError::internal())
        }
    }
}

async fn load_permissions(state: &AppState, user_id: uuid::Uuid) -> Result<Vec<String>, AppError> {
    state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::RbacEffectivePermissions,
            rbac::effective_permissions(&state.pool, user_id),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to load effective permissions");
            AppError::internal()
        })
}

fn can_access_admin(permissions: &[String]) -> bool {
    permissions.iter().any(|code| {
        code == TemplatePermission::RolesManage.code()
            || code == TemplatePermission::MonitoringRead.code()
    })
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
