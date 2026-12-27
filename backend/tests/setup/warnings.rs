use std::{
    io::{self, Write},
    sync::{Arc, Mutex},
};

use notes_backend::features::setup;
use sqlx::PgPool;
use tracing_subscriber::fmt::MakeWriter;

use crate::common;

#[derive(Clone, Default)]
struct LogBuffer {
    bytes: Arc<Mutex<Vec<u8>>>,
}

struct LogWriter {
    bytes: Arc<Mutex<Vec<u8>>>,
}

impl Write for LogWriter {
    fn write(&mut self, buffer: &[u8]) -> io::Result<usize> {
        self.bytes
            .lock()
            .expect("log buffer lock")
            .extend_from_slice(buffer);
        Ok(buffer.len())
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

#[sqlx::test]
async fn pending_setup_without_token_logs_a_warning(pool: PgPool) {
    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    setup::warn_on_startup(&pool, false)
        .await
        .expect("warning check");

    let logs = buffer.contents();
    assert!(logs.contains("setup is pending"), "logs were: {logs}");
    assert!(logs.contains("SETUP_TOKEN"), "logs were: {logs}");
}

#[sqlx::test]
async fn completed_setup_with_token_still_set_logs_a_removal_warning(pool: PgPool) {
    let app =
        common::setup_with_setup_token(pool.clone(), Some(common::setup_api::SETUP_TOKEN)).await;
    let response = common::send(
        &app,
        common::setup_api::admin_request(
            common::setup_api::SETUP_TOKEN,
            "warn@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(response.status, axum::http::StatusCode::CREATED);

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    setup::warn_on_startup(&pool, true)
        .await
        .expect("warning check");

    let logs = buffer.contents();
    assert!(logs.contains("setup is complete"), "logs were: {logs}");
    assert!(logs.contains("remove it"), "logs were: {logs}");
}
