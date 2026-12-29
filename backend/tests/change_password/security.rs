use axum::http::StatusCode;
use sqlx::PgPool;

use crate::{
    common,
    support::{CURRENT_PASSWORD, NEW_PASSWORD},
};

#[sqlx::test]
async fn change_records_fixed_database_operation_without_sensitive_data(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;
    let admin_email = "change-metrics-admin@example.com";
    let admin_password = "Admin Password 2026!!";
    let setup = common::send(
        &app,
        common::setup_api::admin_request(admin_email, admin_password),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let admin_cookie =
        common::admin_login_cookie_with_password(&app, admin_email, admin_password).await;

    let email = "change-metrics@example.com";
    let registered = common::send(&app, common::register_request(email, CURRENT_PASSWORD)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();
    let changed = common::send(
        &app,
        common::change_password_request(Some(&cookie), CURRENT_PASSWORD, NEW_PASSWORD),
    )
    .await;
    assert_eq!(changed.status, StatusCode::NO_CONTENT);

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let operations = body["database"]["operations"]
        .as_array()
        .expect("database.operations array");
    let entry = operations
        .iter()
        .find(|entry| entry["operation"] == "auth_password_change")
        .expect("auth_password_change operation");
    assert!(entry["requests"].as_u64().is_some_and(|count| count >= 1));
    assert_eq!(entry["errors"], 0);

    let metrics =
        String::from_utf8(monitoring.render().expect("render metrics")).expect("utf8 metrics");
    assert!(
        metrics.contains(
            "database_operation_duration_seconds_count{operation=\"auth_password_change\"}"
        ),
        "metrics were:\n{metrics}"
    );
    let overview_text = overview.text();
    for secret in [
        email,
        CURRENT_PASSWORD,
        NEW_PASSWORD,
        admin_password,
        cookie.as_str(),
        admin_cookie.as_str(),
    ] {
        assert!(!metrics.contains(secret), "leaked {secret} into metrics");
        assert!(
            !overview_text.contains(secret),
            "leaked {secret} into overview"
        );
    }
}
