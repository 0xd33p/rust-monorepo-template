use notes_backend::config::SetupToken;
use notes_backend::features::{monitoring::Monitoring, setup};
use sqlx::PgPool;

use crate::common;

use common::logging::LogBuffer;

#[sqlx::test]
async fn pending_setup_without_token_logs_a_warning(pool: PgPool) {
    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let monitoring = Monitoring::with_pool(pool.clone());
    setup::warn_on_startup(&pool, None, &monitoring)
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

    let token = SetupToken::parse(common::setup_api::SETUP_TOKEN.to_owned()).expect("setup token");
    let monitoring = Monitoring::with_pool(pool.clone());
    setup::warn_on_startup(&pool, Some(&token), &monitoring)
        .await
        .expect("warning check");

    let logs = buffer.contents();
    assert!(logs.contains("setup is complete"), "logs were: {logs}");
    assert!(logs.contains("remove it"), "logs were: {logs}");
}
