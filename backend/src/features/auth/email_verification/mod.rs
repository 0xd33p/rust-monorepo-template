mod issue;
mod mail;
mod token;
mod verify;

use axum::{Router, routing::post};

use crate::state::AppState;

pub use issue::{issue_after_registration, store_token};
pub use mail::build_email;
pub use token::{generate_token, hash_token, is_well_formed, verification_link};

pub fn routes() -> Router<AppState> {
    Router::new().route("/auth/verify-email", post(verify::verify_email))
}
