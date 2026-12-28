use notes_backend::features::setup;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

use common::logging::capture_logs;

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

    let (buffer, _guard) = capture_logs();

    let mut state = common::state_with_setup_token(pool, Some(common::setup_api::SETUP_TOKEN));
    let token_path = std::env::temp_dir().join(format!("notes-setup-warning-{}", Uuid::new_v4()));
    setup::prepare_startup(&mut state, &token_path)
        .await
        .expect("warning check");

    let logs = buffer.contents();
    assert!(logs.contains("setup is complete"), "logs were: {logs}");
    assert!(logs.contains("remove it"), "logs were: {logs}");
}
