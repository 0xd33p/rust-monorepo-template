use std::{collections::HashSet, sync::LazyLock};

use argon2::{Algorithm, Argon2, Params, Version, password_hash::PasswordHasher};

const MIN_CHARS: usize = 15;
const MAX_CHARS: usize = 128;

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

fn argon2() -> Argon2<'static> {
    Argon2::new(Algorithm::Argon2id, Version::V0x13, Params::DEFAULT)
}
