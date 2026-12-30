use std::{
    fs,
    path::{Path, PathBuf},
    process::{Command, Output, Stdio},
};

use sqlx::PgPool;
use uuid::Uuid;

pub async fn database_url(pool: &PgPool) -> String {
    let database: String = sqlx::query_scalar("select current_database()")
        .fetch_one(pool)
        .await
        .expect("current database");
    let base = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://starter:starter@127.0.0.1:5432/starter".to_owned());
    let mut url = url::Url::parse(&base).expect("valid DATABASE_URL");
    url.set_path(&format!("/{database}"));
    url.to_string()
}

pub fn binary(dir: &Path) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_app-backend"));
    command.current_dir(dir);
    command.env("LOG_FILTER", "info");
    command.env("BIND_ADDR", "not-a-socket-address");
    command.env("METRICS_BIND_ADDR", "not-a-socket-address");
    command.env("APP_ORIGIN", "not-a-url");
    command
}

pub fn command(database_url: &str) -> Command {
    let mut command = binary(Path::new(env!("CARGO_MANIFEST_DIR")));
    command.env("DATABASE_URL", database_url);
    command
}

pub fn run(database_url: &str, args: &[&str]) -> Output {
    let mut command = command(database_url);
    command.args(args);
    run_command(command)
}

pub fn run_command(mut command: Command) -> Output {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .expect("cli process")
}

pub fn stdout(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

pub fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

pub struct TempDir(PathBuf);

impl TempDir {
    pub fn new() -> Self {
        let path = std::env::temp_dir().join(format!("app-backend-migrate-cli-{}", Uuid::new_v4()));
        fs::create_dir_all(&path).expect("temp dir");
        Self(path)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
