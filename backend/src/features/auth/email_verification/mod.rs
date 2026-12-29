mod cleanup;
mod issue;
mod mail;
mod resend;
mod token;
mod verify;

use axum::{Router, routing::post};

use crate::state::AppState;

pub(crate) use cleanup::delete_expired_unverified_users;
pub(crate) use issue::issue_after_registration;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/auth/verify-email", post(verify::verify_email))
        .route(
            "/auth/resend-verification",
            post(resend::resend_verification),
        )
}
