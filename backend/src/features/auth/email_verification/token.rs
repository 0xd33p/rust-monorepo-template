pub use super::super::token::{generate_token, hash_token};

const MIN_TOKEN_LENGTH: usize = 43;

pub fn verification_link(app_origin: &str, token: &str) -> String {
    format!("{app_origin}/verify-email#token={token}")
}

pub fn is_well_formed(token: &str) -> bool {
    token.len() >= MIN_TOKEN_LENGTH
        && token.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        })
}
