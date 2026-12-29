use std::time::Duration;

use axum::{
    extract::{Request, State},
    middleware::Next,
    response::Response,
};
use axum_login::AuthSession;
use chrono::Utc;
use tower_sessions::{
    Expiry, Session,
    cookie::time::{Duration as TimeDuration, OffsetDateTime},
};

use super::{AuthBackend, user::User};
use crate::{error::AppError, state::AppState};

const ABSOLUTE_EXPIRY_KEY: &str = "auth.absolute_expiry_ms";
const ADMIN_SCOPE_KEY: &str = "auth.admin_scope";
const PASSWORD_VERSION_KEY: &str = "auth.password_version";

pub async fn establish(
    auth_session: &AuthSession<AuthBackend>,
    session: &Session,
    user: &User,
    idle_timeout: Duration,
    absolute_timeout: Duration,
) -> Result<(), AppError> {
    replace_existing_session(auth_session, session).await?;
    auth_session.login(user).await.map_err(|error| {
        tracing::error!(error = %error, "failed to start session");
        AppError::internal()
    })?;
    session.cycle_id().await.map_err(|error| {
        tracing::error!(error = %error, "failed to rotate session");
        AppError::internal()
    })?;

    let absolute_deadline_ms = Utc::now()
        .timestamp_millis()
        .saturating_add(duration_millis(absolute_timeout));
    session
        .insert(ABSOLUTE_EXPIRY_KEY, absolute_deadline_ms)
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to store session expiry");
            AppError::internal()
        })?;
    session
        .insert(PASSWORD_VERSION_KEY, user.password_version)
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to store session password version");
            AppError::internal()
        })?;
    apply_expiry(session, idle_timeout, absolute_deadline_ms);
    Ok(())
}

pub async fn establish_admin(
    auth_session: &AuthSession<AuthBackend>,
    session: &Session,
    user: &User,
    idle_timeout: Duration,
    absolute_timeout: Duration,
) -> Result<(), AppError> {
    establish(auth_session, session, user, idle_timeout, absolute_timeout).await?;
    session
        .insert(ADMIN_SCOPE_KEY, true)
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to store admin scope");
            AppError::internal()
        })
}

pub async fn has_admin_scope(session: &Session) -> Result<bool, AppError> {
    session
        .get::<bool>(ADMIN_SCOPE_KEY)
        .await
        .map(|value| value == Some(true))
        .map_err(|error| {
            tracing::error!(error = %error, "failed to read admin scope");
            AppError::internal()
        })
}

pub async fn clear_admin_scope(session: &Session) -> Result<(), AppError> {
    session
        .remove::<bool>(ADMIN_SCOPE_KEY)
        .await
        .map(|_| ())
        .map_err(|error| {
            tracing::error!(error = %error, "failed to clear admin scope");
            AppError::internal()
        })
}

pub async fn update_password_version(
    session: &Session,
    password_version: i32,
) -> Result<(), AppError> {
    session
        .insert(PASSWORD_VERSION_KEY, password_version)
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to update session password version");
            AppError::internal()
        })
}

pub async fn enforce_lifetime(
    State(state): State<AppState>,
    auth_session: AuthSession<AuthBackend>,
    session: Session,
    request: Request,
    next: Next,
) -> Result<Response, AppError> {
    if let Some(auth_user) = auth_session.user().await {
        let deadline = session
            .get::<i64>(ABSOLUTE_EXPIRY_KEY)
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "failed to read session expiry");
                AppError::internal()
            })?;
        let stored_version = session
            .get::<i32>(PASSWORD_VERSION_KEY)
            .await
            .map_err(|error| {
                tracing::error!(error = %error, "failed to read session password version");
                AppError::internal()
            })?;
        let version_current = stored_version == Some(auth_user.password_version);

        match deadline {
            Some(deadline) if Utc::now().timestamp_millis() < deadline && version_current => {
                apply_expiry(&session, state.session_idle_timeout, deadline);
            }
            _ => {
                auth_session.logout().await.map_err(|error| {
                    tracing::error!(error = %error, "failed to clear invalid session");
                    AppError::internal()
                })?;
            }
        }
    }

    Ok(next.run(request).await)
}

async fn replace_existing_session(
    auth_session: &AuthSession<AuthBackend>,
    session: &Session,
) -> Result<(), AppError> {
    if auth_session.user().await.is_some() {
        auth_session.logout().await.map_err(|error| {
            tracing::error!(error = %error, "failed to end previous session");
            AppError::internal()
        })?;
    } else if session.id().is_some() {
        session.flush().await.map_err(|error| {
            tracing::error!(error = %error, "failed to clear previous session");
            AppError::internal()
        })?;
    } else {
        session.clear().await;
    }
    Ok(())
}

fn apply_expiry(session: &Session, idle_timeout: Duration, absolute_deadline_ms: i64) {
    let idle_deadline = OffsetDateTime::now_utc() + to_time_duration(idle_timeout);
    let absolute_deadline =
        OffsetDateTime::from_unix_timestamp_nanos(i128::from(absolute_deadline_ms) * 1_000_000)
            .unwrap_or_else(|_| OffsetDateTime::now_utc());
    session.set_expiry(Some(Expiry::AtDateTime(
        idle_deadline.min(absolute_deadline),
    )));
}

pub(crate) fn to_time_duration(timeout: Duration) -> TimeDuration {
    TimeDuration::nanoseconds(i64::try_from(timeout.as_nanos()).unwrap_or(i64::MAX))
}

fn duration_millis(timeout: Duration) -> i64 {
    i64::try_from(timeout.as_millis()).unwrap_or(i64::MAX)
}
