use std::{
    io::{BufRead, BufReader, Write},
    process::{Child, ChildStdout, Command, Output, Stdio},
    time::Duration,
};

use axum::{Router, http::StatusCode};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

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

pub fn command(database_url: &str) -> Command {
    let mut command = Command::new(env!("CARGO_BIN_EXE_notes-backend"));
    command.current_dir(env!("CARGO_MANIFEST_DIR"));
    command.env("DATABASE_URL", database_url);
    command.env("LOG_FILTER", "info");
    command.env_remove("SETUP_TOKEN");
    command
}

pub fn run(database_url: &str, args: &[&str], input: &str) -> Output {
    let mut command = command(database_url);
    command.args(args);
    run_command(command, input)
}

pub fn run_with_env(
    database_url: &str,
    args: &[&str],
    input: &str,
    envs: &[(&str, &str)],
) -> Output {
    let mut command = command(database_url);
    command.args(args);
    for (name, value) in envs {
        command.env(name, value);
    }
    run_command(command, input)
}

fn run_command(mut command: Command, input: &str) -> Output {
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("cli process");
    child
        .stdin
        .take()
        .expect("stdin")
        .write_all(input.as_bytes())
        .expect("write confirmation");
    child.wait_with_output().expect("cli output")
}

pub struct InteractiveCli {
    child: Option<Child>,
    pub stdout: BufReader<ChildStdout>,
}

impl InteractiveCli {
    pub fn spawn(database_url: &str, args: &[&str]) -> Self {
        let mut child = command(database_url)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("cli process");
        let stdout = BufReader::new(child.stdout.take().expect("stdout"));
        Self {
            child: Some(child),
            stdout,
        }
    }

    pub fn read_user_details(&mut self) -> String {
        let mut details = String::new();
        for _ in 0..3 {
            self.stdout
                .read_line(&mut details)
                .expect("user details line");
        }
        details
    }

    pub fn confirm(mut self, input: &str) -> Output {
        self.confirm_without_waiting(input);
        self.wait()
    }

    pub fn confirm_without_waiting(&mut self, input: &str) {
        if let Some(mut stdin) = self.child.as_mut().expect("running cli").stdin.take() {
            stdin
                .write_all(input.as_bytes())
                .expect("write confirmation");
        }
    }

    pub fn wait(mut self) -> Output {
        let output = self
            .child
            .take()
            .expect("running cli")
            .wait_with_output()
            .expect("cli output");
        drop(self);
        output
    }
}

impl Drop for InteractiveCli {
    fn drop(&mut self) {
        if let Some(child) = self.child.as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

pub async fn wait_for_lock_waiters(pool: &PgPool, expected: i64) {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(5);
    loop {
        let waiting: i64 = sqlx::query_scalar(
            r#"
            select count(*)
            from pg_stat_activity
            where datname = current_database()
              and wait_event_type = 'Lock'
            "#,
        )
        .fetch_one(pool)
        .await
        .expect("lock waiters");
        if waiting >= expected {
            return;
        }
        assert!(
            tokio::time::Instant::now() < deadline,
            "expected {expected} lock waiters, found {waiting}"
        );
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

pub async fn register(app: &Router, email: &str) -> Uuid {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("UUID")
}

pub fn stdout(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

pub fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}
