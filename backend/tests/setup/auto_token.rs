use std::path::PathBuf;

use axum::http::StatusCode;
use notes_backend::{app, config::SetupToken, db, features::setup};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

use common::logging::capture_logs;

fn temp_token_path() -> (PathBuf, PathBuf) {
    let dir = std::env::temp_dir().join(format!("notes-setup-token-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&dir).expect("temp token directory");
    let path = dir.join(".setup-token");
    (dir, path)
}

#[sqlx::test]
async fn startup_generates_persisted_token_and_setup_removes_it(pool: PgPool) {
    db::run_migrations(&pool)
        .await
        .expect("database migrations should run");
    let (dir, path) = temp_token_path();
    let (buffer, _guard) = capture_logs();

    let mut state = common::state_with_setup_token(pool.clone(), None);
    setup::prepare_startup(&mut state, &path)
        .await
        .expect("startup token preparation");

    let token = std::fs::read_to_string(&path).expect("generated setup token file");
    assert_eq!(token.len(), 64, "token length: {token:?}");
    let parsed = SetupToken::parse(token.clone()).expect("generated token should be valid");
    assert_eq!(
        state.setup_token.as_ref().map(SetupToken::as_str),
        Some(parsed.as_str())
    );
    assert_eq!(state.setup_token_file.as_deref(), Some(path.as_path()));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&path)
            .expect("token metadata")
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(mode, 0o600, "token file must be owner-only");
    }

    let app = app::router(state);
    let status = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(status.status, StatusCode::OK);
    assert_eq!(
        status.json(),
        json!({ "required": true, "token_configured": true })
    );

    let completed = common::send(
        &app,
        common::setup_api::admin_request(&token, "auto@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(completed.status, StatusCode::CREATED);
    assert!(!completed.text().contains(&token));
    assert!(
        !path.exists(),
        "generated token file should be removed after setup completion"
    );
    let after_completion = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(
        after_completion.json(),
        json!({ "required": false, "token_configured": false })
    );

    let logs = buffer.contents();
    assert!(
        logs.contains("setup token ready") && logs.contains(&path.display().to_string()),
        "startup should mention the token file path without the value: {logs}"
    );
    assert!(
        !logs.contains(&token),
        "setup token leaked into logs: {logs}"
    );

    let mut restart_state = common::state_with_setup_token(pool.clone(), None);
    setup::prepare_startup(&mut restart_state, &path)
        .await
        .expect("completed startup preparation");
    assert!(restart_state.setup_token.is_none());
    assert!(restart_state.setup_token_file.is_none());
    let restart_app = app::router(restart_state);
    let restart_status = common::send(&restart_app, common::setup_api::status_request()).await;
    assert_eq!(
        restart_status.json(),
        json!({ "required": false, "token_configured": false })
    );
    let _ = std::fs::remove_dir_all(dir);
}

#[sqlx::test]
async fn startup_reuses_existing_generated_token_file(pool: PgPool) {
    db::run_migrations(&pool)
        .await
        .expect("database migrations should run");
    let (dir, path) = temp_token_path();
    let existing = "persisted-setup-token-0123456789abcdef";
    std::fs::write(&path, existing).expect("seed token file");

    let mut state = common::state_with_setup_token(pool, None);
    setup::prepare_startup(&mut state, &path)
        .await
        .expect("startup token preparation");

    assert_eq!(
        state.setup_token.as_ref().map(SetupToken::as_str),
        Some(existing)
    );
    assert_eq!(
        std::fs::read_to_string(&path).expect("token file remains"),
        existing
    );
    let _ = std::fs::remove_dir_all(dir);
}

#[sqlx::test]
async fn explicit_setup_token_takes_precedence_without_creating_file(pool: PgPool) {
    db::run_migrations(&pool)
        .await
        .expect("database migrations should run");
    let (dir, path) = temp_token_path();
    let mut state = common::state_with_setup_token(pool, Some(common::setup_api::SETUP_TOKEN));

    setup::prepare_startup(&mut state, &path)
        .await
        .expect("startup token preparation");

    assert_eq!(
        state.setup_token.as_ref().map(SetupToken::as_str),
        Some(common::setup_api::SETUP_TOKEN)
    );
    assert!(state.setup_token_file.is_none());
    assert!(!path.exists(), "explicit token must not create token file");
    let _ = std::fs::remove_dir_all(dir);
}

#[sqlx::test]
async fn missing_token_directory_keeps_setup_unavailable(pool: PgPool) {
    db::run_migrations(&pool)
        .await
        .expect("database migrations should run");
    let dir = std::env::temp_dir().join(format!("notes-setup-token-{}", Uuid::new_v4()));
    let path = dir.join("missing").join(".setup-token");
    let (buffer, _guard) = capture_logs();

    let mut state = common::state_with_setup_token(pool, None);
    setup::prepare_startup(&mut state, &path)
        .await
        .expect("startup should continue when token file cannot be written");

    assert!(state.setup_token.is_none());
    assert!(state.setup_token_file.is_none());
    let app = app::router(state);
    let status = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(
        status.json(),
        json!({ "required": true, "token_configured": false })
    );
    let attempt = common::send(
        &app,
        common::setup_api::admin_request(
            "anything-long-enough",
            "blocked@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(attempt.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(attempt.json()["error"]["code"], "setup_unavailable");
    let logs = buffer.contents();
    assert!(
        logs.contains("could not prepare setup token file"),
        "fallback warning should mention token file: {logs}"
    );
}

#[sqlx::test]
async fn completed_setup_removes_stale_generated_token_file(pool: PgPool) {
    db::run_migrations(&pool)
        .await
        .expect("database migrations should run");
    let app =
        common::setup_with_setup_token(pool.clone(), Some(common::setup_api::SETUP_TOKEN)).await;
    let completed = common::send(
        &app,
        common::setup_api::admin_request(
            common::setup_api::SETUP_TOKEN,
            "owner@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(completed.status, StatusCode::CREATED);

    let (dir, path) = temp_token_path();
    std::fs::write(&path, "stale-setup-token-0123456789abcdef").expect("stale token file");
    let mut state = common::state_with_setup_token(pool, None);
    setup::prepare_startup(&mut state, &path)
        .await
        .expect("completed startup preparation");

    assert!(state.setup_token.is_none());
    assert!(
        !path.exists(),
        "stale generated token file should be removed"
    );
    let _ = std::fs::remove_dir_all(dir);
}
