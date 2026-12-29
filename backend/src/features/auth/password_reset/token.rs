pub use super::super::token::{generate_token, hash_token};

pub fn reset_link(app_origin: &str, token: &str) -> String {
    format!("{app_origin}/reset-password#token={token}")
}
