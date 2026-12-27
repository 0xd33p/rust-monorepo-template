use axum_login::AuthnBackend;
use sqlx::PgPool;
use uuid::Uuid;

use super::{
    password, throttle,
    user::{self, User},
    validation,
};
use crate::config::ThrottleConfig;

#[derive(Clone)]
pub struct AuthBackend {
    pool: PgPool,
    throttle: ThrottleConfig,
}

impl AuthBackend {
    pub fn new(pool: PgPool, throttle: ThrottleConfig) -> Self {
        Self { pool, throttle }
    }
}

pub struct Credentials {
    pub email: String,
    pub password: String,
}

#[derive(Debug, thiserror::Error)]
pub enum BackendError {
    #[error("database error: {0}")]
    Database(#[from] sqlx::Error),
    #[error("password verification task failed: {0}")]
    Task(String),
    #[error("too many sign-in attempts")]
    RateLimited,
}

impl AuthnBackend for AuthBackend {
    type User = User;
    type Credentials = Credentials;
    type Error = BackendError;

    async fn authenticate(
        &self,
        credentials: Self::Credentials,
    ) -> Result<Option<Self::User>, Self::Error> {
        let user = match validation::normalize_email(&credentials.email) {
            Some(email) => user::find_by_email(&self.pool, &email).await?,
            None => None,
        };

        let password = credentials.password;
        let Some(user) = user else {
            verify_off_thread(password, password::DUMMY_PASSWORD_HASH).await?;
            return Ok(None);
        };

        if throttle::is_locked(&self.pool, user.id).await? {
            return Err(BackendError::RateLimited);
        }

        let password_hash = user.password_hash.clone();
        if verify_off_thread(password, &password_hash).await? {
            throttle::clear_failures(&self.pool, user.id).await?;
            Ok(Some(user))
        } else {
            throttle::record_failure(
                &self.pool,
                user.id,
                self.throttle.login_max_failures,
                self.throttle.login_lockout,
            )
            .await?;
            Ok(None)
        }
    }

    async fn get_user(&self, user_id: &Uuid) -> Result<Option<Self::User>, Self::Error> {
        Ok(user::find_by_id(&self.pool, *user_id).await?)
    }
}

async fn verify_off_thread(password: String, hash: &str) -> Result<bool, BackendError> {
    let hash = hash.to_owned();
    tokio::task::spawn_blocking(move || password::verify(&password, &hash))
        .await
        .map_err(|error| BackendError::Task(error.to_string()))
}
