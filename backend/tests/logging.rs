use std::{
    io::{self, Write},
    sync::{Arc, Mutex},
};

use axum::{body::Body, http::Request};
use http_body_util::BodyExt;
use notes_backend::{app::router, state::AppState};
use sqlx::postgres::PgPoolOptions;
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

    let response = router(AppState { pool })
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
