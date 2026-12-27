mod common;

use std::{
    io::{self, Write},
    sync::{Arc, Mutex},
};

use axum::{body::Body, http::Request};
use http_body_util::BodyExt;
use notes_backend::{app::router, state::AppState};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tower::ServiceExt;
use tracing_subscriber::fmt::MakeWriter;

#[derive(Clone, Default)]
struct LogBuffer {
    bytes: Arc<Mutex<Vec<u8>>>,
}

struct LogWriter {
    bytes: Arc<Mutex<Vec<u8>>>,
}

impl Write for LogWriter {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.bytes
            .lock()
            .expect("log buffer lock")
            .extend_from_slice(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl<'a> MakeWriter<'a> for LogBuffer {
    type Writer = LogWriter;

    fn make_writer(&'a self) -> Self::Writer {
        LogWriter {
            bytes: Arc::clone(&self.bytes),
        }
    }
}

impl LogBuffer {
    fn contents(&self) -> String {
        let bytes = self.bytes.lock().expect("log buffer lock");
        String::from_utf8_lossy(&bytes).into_owned()
    }
}

fn state(pool: PgPool) -> AppState {
    common::state(pool)
}

#[tokio::test]
async fn request_logs_omit_query_and_sensitive_headers() {
    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://starter:starter@127.0.0.1:5432/starter".to_owned());
    let pool = PgPoolOptions::new()
        .connect_lazy(&database_url)
        .expect("valid database URL");
    pool.close().await;

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = router(state(pool))
        .oneshot(
            Request::builder()
                .uri("/api/health?token=supersecretquery")
                .header("cookie", "session=supersecretcookie")
                .header("authorization", "Bearer supersecrettoken")
                .body(Body::empty())
                .expect("valid request"),
        )
        .await
        .expect("app should respond");

    assert_eq!(response.status().as_u16(), 200);
    let _ = response
        .into_body()
        .collect()
        .await
        .expect("body should collect");

    let logs = buffer.contents();
    assert!(logs.contains("method=GET"), "logs were: {logs}");
    assert!(logs.contains("path=/api/health"), "logs were: {logs}");
    assert!(!logs.contains("supersecret"), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
    assert!(!logs.contains("authorization"), "logs were: {logs}");
}

#[sqlx::test]
async fn registration_logs_omit_password_and_session_cookie(pool: PgPool) {
    let app = common::setup(pool).await;
    let password = "UniquePass 123!";
    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = common::send(&app, common::register_request("logs@example.com", password)).await;

    assert_eq!(response.status.as_u16(), 201);
    let cookie_pair = response.session_cookie_pair();
    let session_id = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(!response.text().contains(password));

    let logs = buffer.contents();
    assert!(
        logs.contains("path=/api/auth/register"),
        "logs were: {logs}"
    );
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(!logs.contains(session_id), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
}

#[sqlx::test]
async fn setup_logs_omit_token_password_and_session_cookie(pool: PgPool) {
    let app = common::setup_with_setup_token(pool, Some(common::setup_api::SETUP_TOKEN)).await;
    let wrong_token = "wrong-setup-token-secret-1234";
    let password = "UniquePass 123!";

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let rejected = common::send(
        &app,
        common::setup_api::admin_request(wrong_token, "logs@example.com", password),
    )
    .await;
    assert_eq!(rejected.status.as_u16(), 403);

    let response = common::send(
        &app,
        common::setup_api::admin_request(
            common::setup_api::SETUP_TOKEN,
            "logs@example.com",
            password,
        ),
    )
    .await;

    assert_eq!(response.status.as_u16(), 201);
    let cookie_pair = response.session_cookie_pair();
    let session_id = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(!response.text().contains(password));

    let logs = buffer.contents();
    assert!(logs.contains("path=/api/setup/admin"), "logs were: {logs}");
    assert!(logs.contains("setup completed"), "logs were: {logs}");
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(
        !logs.contains(common::setup_api::SETUP_TOKEN),
        "logs were: {logs}"
    );
    assert!(!logs.contains(wrong_token), "logs were: {logs}");
    assert!(!logs.contains(session_id), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
}

#[sqlx::test]
async fn sign_in_logs_omit_password_and_session_cookie(pool: PgPool) {
    let app = common::setup(pool).await;
    let email = "login-logs@example.com";
    let password = "UniquePass 123!";
    let registered = common::send(&app, common::register_request(email, password)).await;
    assert_eq!(registered.status.as_u16(), 201);
    let registered_cookie = registered.session_cookie_pair();
    let _logout = common::send(&app, common::logout_request(Some(&registered_cookie))).await;

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = common::send(&app, common::login_request(email, password)).await;

    assert_eq!(response.status.as_u16(), 200);
    let cookie_pair = response.session_cookie_pair();
    let session_id = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(!response.text().contains(password));

    let logs = buffer.contents();
    assert!(logs.contains("path=/api/auth/login"), "logs were: {logs}");
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(!logs.contains(session_id), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
}
