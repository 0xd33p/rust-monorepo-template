use axum::extract::FromRequestParts;
use axum::http::request::Parts;
use axum_login::AuthSession;

use super::{AuthBackend, user::User};
use crate::{error::AppError, state::AppState};

pub struct SignedInUser(pub User);

impl FromRequestParts<AppState> for SignedInUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let auth_session = AuthSession::<AuthBackend>::from_request_parts(parts, state)
            .await
            .map_err(|_| AppError::internal())?;
        let user = auth_session
            .user()
            .await
            .ok_or_else(AppError::unauthorized)?;
        Ok(Self(user))
    }
}
