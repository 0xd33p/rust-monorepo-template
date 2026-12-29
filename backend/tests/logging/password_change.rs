use crate::common::{self, logging::capture_logs};
use axum::http::StatusCode;
use sqlx::PgPool;

const CURRENT_PASSWORD: &str = "Change Log Current 2026!";
const NEW_PASSWORD: &str = "Change Log New 2026!";

#[sqlx::test]
async fn password_change_logs_omit_passwords_email_and_session(pool: PgPool) {
    let app = common::setup(pool).await;
    let email = "change-log-free@example.com";
    let registered = common::send(&app, common::register_request(email, CURRENT_PASSWORD)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();
    let session_cookie = registered.session_set_cookie();

    let (buffer, _guard) = capture_logs();

    let wrong = common::send(
        &app,
        common::change_password_request(
            Some(&cookie),
            "Change Log Wrong Current 2026!",
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(wrong.status, StatusCode::BAD_REQUEST);
    assert_eq!(wrong.json()["error"]["code"], "invalid_current_password");

    let changed = common::send(
        &app,
        common::change_password_request(Some(&cookie), CURRENT_PASSWORD, NEW_PASSWORD),
    )
    .await;
    assert_eq!(changed.status, StatusCode::NO_CONTENT);

    let logs = buffer.contents();
    assert!(
        logs.contains("/api/auth/password/change"),
        "logs were: {logs}"
    );
    for secret in [
        email,
        CURRENT_PASSWORD,
        NEW_PASSWORD,
        "Change Log Wrong Current 2026!",
        cookie.as_str(),
        session_cookie.as_str(),
        "argon2",
    ] {
        assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
    }
}
