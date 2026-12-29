mod forgot;
mod reset;
mod token;

use axum::{Router, routing::post};

use crate::state::AppState;

pub use forgot::{build_email, delete_expired_tokens, store_token};
pub use token::{generate_token, hash_token, reset_link};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/auth/password/forgot", post(forgot::request_reset))
        .route("/auth/password/reset", post(reset::reset_password))
}
