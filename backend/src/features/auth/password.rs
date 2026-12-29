use std::{collections::HashSet, sync::LazyLock};

use argon2::{
    Algorithm, Argon2, Params, Version,
    password_hash::{PasswordHasher, PasswordVerifier},
};

const MIN_CHARS: usize = 15;
const MAX_CHARS: usize = 128;
pub const DUMMY_PASSWORD_HASH: &str = "$argon2id$v=19$m=19456,t=2,p=1$Q1MK9K8yGWtzjUYuBqQ/HA$LI3cjDyK8d6CD+vaU0FeYjX184myGKAtopRczQjHJGQ";

static COMMON_PASSWORDS: LazyLock<HashSet<String>> = LazyLock::new(|| {
    include_str!("common-passwords.txt")
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_lowercase)
        .collect()
});

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PasswordProblem {
    Short,
    Long,
    Common,
}

pub fn validate(password: &str) -> Result<(), PasswordProblem> {
    let count = password.chars().count();
    if count < MIN_CHARS {
        return Err(PasswordProblem::Short);
    }
    if count > MAX_CHARS {
        return Err(PasswordProblem::Long);
    }

    let lowercased = password.to_lowercase();
    if COMMON_PASSWORDS.contains(&lowercased) {
        return Err(PasswordProblem::Common);
    }

    Ok(())
}

pub(crate) fn hash(password: &str) -> Result<String, argon2::password_hash::Error> {
    argon2()
        .hash_password(password.as_bytes())
        .map(|hash| hash.to_string())
}

pub(crate) fn verify(password: &str, hash: &str) -> bool {
    argon2().verify_password(password.as_bytes(), hash).is_ok()
}

pub(crate) async fn verify_off_thread(
    password: String,
    hash: String,
) -> Result<bool, tokio::task::JoinError> {
    tokio::task::spawn_blocking(move || verify(&password, &hash)).await
}

fn argon2() -> Argon2<'static> {
    Argon2::new(Algorithm::Argon2id, Version::V0x13, Params::DEFAULT)
}
