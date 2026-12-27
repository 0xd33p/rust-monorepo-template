use axum_login::AuthnBackend;
use sqlx::PgPool;
use uuid::Uuid;

use super::user::{self, User};

#[derive(Clone)]
pub struct AuthBackend {
    pool: PgPool,
}

impl AuthBackend {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum BackendError {
    #[error("database error: {0}")]
    Database(#[from] sqlx::Error),
}

impl AuthnBackend for AuthBackend {
    type User = User;
    type Credentials = ();
    type Error = BackendError;

    async fn authenticate(
        &self,
        _credentials: Self::Credentials,
    ) -> Result<Option<Self::User>, Self::Error> {
        Ok(None)
    }

    async fn get_user(&self, user_id: &Uuid) -> Result<Option<Self::User>, Self::Error> {
        Ok(user::find_by_id(&self.pool, *user_id).await?)
    }
}
