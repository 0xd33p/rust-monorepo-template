use std::{
    fs::{self, OpenOptions},
    io::{self, ErrorKind, Write},
    path::Path,
};

use uuid::Uuid;

use super::store;
use crate::{config::SetupToken, features::monitoring::DatabaseOperation, state::AppState};

pub const SETUP_TOKEN_FILE: &str = ".setup-token";

pub async fn prepare_startup(state: &mut AppState, token_path: &Path) -> Result<(), sqlx::Error> {
    let completed = state
        .monitoring
        .time_database_operation(
            DatabaseOperation::SetupStatus,
            store::completed_at(&state.pool),
        )
        .await?;
    if completed.is_some() {
        if state.setup_token.is_some() {
            tracing::warn!(
                "setup is complete but SETUP_TOKEN is still configured; remove it from the environment"
            );
        }
        remove_token_file(token_path);
        return Ok(());
    }
    if state.setup_token.is_some() {
        remove_token_file(token_path);
        return Ok(());
    }
    match load_or_generate(token_path) {
        Ok(token) => {
            state.setup_token = Some(token);
            state.setup_token_file = Some(token_path.to_owned());
            tracing::info!(
                path = %token_path.display(),
                "setup token ready; read it from this file to complete first-run admin onboarding"
            );
        }
        Err(error) => {
            tracing::warn!(
                error = %error,
                path = %token_path.display(),
                "could not prepare setup token file; admin onboarding is unavailable"
            );
        }
    }
    Ok(())
}

fn load_or_generate(path: &Path) -> io::Result<SetupToken> {
    match create_token_file(path) {
        Ok(token) => Ok(token),
        Err(error) if error.kind() == ErrorKind::AlreadyExists => read_token_file(path),
        Err(error) => Err(error),
    }
}

fn generate_token() -> SetupToken {
    let candidate = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    SetupToken::parse(candidate).expect("generated setup token is valid")
}

fn create_token_file(path: &Path) -> io::Result<SetupToken> {
    let token = generate_token();
    let parent = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let temp_path = parent.join(format!(".setup-token.{}", Uuid::new_v4().simple()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&temp_path)?;
    let write_result = file
        .write_all(token.as_str().as_bytes())
        .and_then(|_| file.sync_all());
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temp_path);
        return Err(error);
    }
    let link_result = fs::hard_link(&temp_path, path);
    let _ = fs::remove_file(&temp_path);
    link_result.map(|()| token)
}

fn read_token_file(path: &Path) -> io::Result<SetupToken> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.file_type().is_file() {
        return Err(io::Error::new(
            ErrorKind::InvalidData,
            "setup token path must be a regular file",
        ));
    }
    let contents = fs::read_to_string(path)?;
    let token = SetupToken::parse(contents.trim().to_owned()).map_err(|_| {
        io::Error::new(
            ErrorKind::InvalidData,
            "setup token file does not contain a valid token",
        )
    })?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))?;
    }
    Ok(token)
}

pub(super) fn remove_token_file(path: &Path) {
    match fs::remove_file(path) {
        Ok(()) => {
            tracing::info!(path = %path.display(), "removed generated setup token file");
        }
        Err(error) if error.kind() == ErrorKind::NotFound => {}
        Err(error) => {
            tracing::warn!(
                error = %error,
                path = %path.display(),
                "could not remove generated setup token file"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{generate_token, load_or_generate};
    use crate::{config::SetupToken, features::setup::SETUP_TOKEN_FILE};
    use std::fs;
    use uuid::Uuid;

    fn temp_path() -> std::path::PathBuf {
        std::env::temp_dir()
            .join(format!("notes-setup-token-unit-{}", Uuid::new_v4()))
            .join(SETUP_TOKEN_FILE)
    }

    #[test]
    fn generated_tokens_are_valid_and_distinct() {
        let first = generate_token();
        let second = generate_token();
        assert!(SetupToken::parse(first.as_str().to_owned()).is_ok());
        assert_ne!(first.as_str(), second.as_str());
    }

    #[test]
    fn loading_existing_file_preserves_existing_token() {
        let path = temp_path();
        let directory = path.parent().expect("temp directory");
        fs::create_dir_all(directory).expect("temp directory");
        let existing = "existing-setup-token-0123456789abcdef";
        fs::write(&path, format!("{existing}\n")).expect("write token file");
        let loaded = load_or_generate(&path).expect("load token");
        assert_eq!(loaded.as_str(), existing);
        let _ = fs::remove_dir_all(directory);
    }

    #[cfg(unix)]
    #[test]
    fn rejects_symlink_token_file() {
        use std::os::unix::fs::symlink;

        let path = temp_path();
        let directory = path.parent().expect("temp directory");
        let target = directory.join("target");
        fs::create_dir_all(directory).expect("temp directory");
        fs::write(&target, "existing-setup-token-0123456789abcdef").expect("write target");
        symlink(&target, &path).expect("create symlink");
        assert!(load_or_generate(&path).is_err());
        let _ = fs::remove_dir_all(directory);
    }
}
