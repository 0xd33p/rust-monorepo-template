mod admin;

use std::{
    ffi::OsString,
    io::{self, Write},
};

use sqlx::PgPool;
use thiserror::Error;

use crate::{
    db,
    features::{auth, setup},
};

pub enum Command {
    AdminGrant { email: String },
    Migrate,
}

#[derive(Debug, Error)]
pub enum CliError {
    #[error("usage: app-backend admin grant <email>\n       app-backend migrate")]
    Usage,
    #[error("DATABASE_URL must be set")]
    MissingDatabaseUrl,
    #[error("invalid DATABASE_URL: {0}")]
    InvalidDatabaseUrl(String),
    #[error("failed to connect to DATABASE_URL: {0}")]
    DatabaseConnection(sqlx::Error),
    #[error("invalid email address: {0}")]
    InvalidEmail(String),
    #[error("no user found for email {0}")]
    UserNotFound(String),
    #[error("grant cancelled; no changes were made")]
    Cancelled,
    #[error("setup was completed by another request; no changes were made")]
    SetupCompletedConcurrently,
    #[error("built-in admin role is missing")]
    MissingAdminRole,
    #[error("database error: {0}")]
    Database(#[from] sqlx::Error),
    #[error("failed to read confirmation: {0}")]
    Input(#[from] io::Error),
}

pub fn parse(args: impl IntoIterator<Item = OsString>) -> Result<Option<Command>, CliError> {
    let args = args
        .into_iter()
        .map(|arg| arg.into_string().map_err(|_| CliError::Usage))
        .collect::<Result<Vec<_>, _>>()?;

    match args.as_slice() {
        [command] if command == "migrate" => Ok(Some(Command::Migrate)),
        [command, action, email] if command == "admin" && action == "grant" => {
            Ok(Some(Command::AdminGrant {
                email: email.clone(),
            }))
        }
        [] => Ok(None),
        _ => Err(CliError::Usage),
    }
}

pub async fn run(command: Command) -> Result<(), CliError> {
    match command {
        Command::AdminGrant { email } => grant_admin(&email).await,
        Command::Migrate => migrate().await,
    }
}

async fn migrate() -> Result<(), CliError> {
    let database_url = database_url_from_env()?;
    let pool = connect(&database_url).await?;
    let result = db::run_migrations(&pool).await;
    pool.close().await;
    result?;
    println!("Migrations complete.");
    Ok(())
}

fn database_url_from_env() -> Result<String, CliError> {
    let raw = std::env::var("DATABASE_URL").map_err(|_| CliError::MissingDatabaseUrl)?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(CliError::MissingDatabaseUrl);
    }
    let parsed = url::Url::parse(trimmed)
        .map_err(|error| CliError::InvalidDatabaseUrl(error.to_string()))?;
    if !matches!(parsed.scheme(), "postgres" | "postgresql") {
        return Err(CliError::InvalidDatabaseUrl(
            "expected a postgres:// or postgresql:// URL".to_owned(),
        ));
    }
    Ok(trimmed.to_owned())
}

async fn connect(database_url: &str) -> Result<PgPool, CliError> {
    db::connect(database_url)
        .await
        .map_err(CliError::DatabaseConnection)
}

async fn grant_admin(raw_email: &str) -> Result<(), CliError> {
    let email = auth::validation::normalize_email(raw_email)
        .ok_or_else(|| CliError::InvalidEmail(raw_email.trim().to_owned()))?;
    let database_url = database_url_from_env()?;
    let pool = connect(&database_url).await?;
    let user = admin::find_user(&pool, &email)
        .await?
        .ok_or_else(|| CliError::UserNotFound(email.clone()))?;
    let setup_phase = setup::setup_phase(&pool).await?;

    println!("User ID: {}", user.id);
    println!("Email: {}", user.email);
    println!("Created at: {}", user.created_at.to_rfc3339());
    if !confirm()? {
        return Err(CliError::Cancelled);
    }

    let outcome = match setup::grant_admin(&pool, user.id, setup_phase).await {
        Ok(outcome) => outcome,
        Err(setup::GrantAdminError::SetupCompleted) => {
            return Err(CliError::SetupCompletedConcurrently);
        }
        Err(setup::GrantAdminError::MissingAdminRole) => {
            return Err(CliError::MissingAdminRole);
        }
        Err(setup::GrantAdminError::Database(error)) => return Err(CliError::Database(error)),
    };

    if outcome.already_admin {
        tracing::info!(
            user_id = %user.id,
            role = "admin",
            changed = false,
            "admin role already assigned"
        );
    } else {
        tracing::info!(
            user_id = %user.id,
            role = "admin",
            changed = true,
            "admin role granted"
        );
    }
    if outcome.completed_setup {
        tracing::info!(user_id = %user.id, "setup completed");
    }

    match (outcome.completed_setup, outcome.already_admin) {
        (true, true) => println!(
            "User {} already had the admin role and setup is now complete.",
            user.email
        ),
        (true, false) => println!("Admin role granted to {} and setup completed.", user.email),
        (false, true) => println!("User {} already has the admin role.", user.email),
        (false, false) => println!("Admin role granted to {}.", user.email),
    }

    pool.close().await;
    Ok(())
}

fn confirm() -> Result<bool, CliError> {
    print!("Grant the built-in admin role to this user? [y/N] ");
    io::stdout().flush()?;
    let mut answer = String::new();
    if io::stdin().read_line(&mut answer)? == 0 {
        return Ok(false);
    }
    let answer = answer.trim().to_ascii_lowercase();
    Ok(answer == "y" || answer == "yes")
}
