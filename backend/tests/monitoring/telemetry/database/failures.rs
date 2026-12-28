use axum::http::StatusCode;
use notes_backend::{background::run_session_cleanup_cycle, features::monitoring::Monitoring};
use serde_json::json;
use sqlx::PgPool;

use super::{assert_operation_entry, metric_value, operation};
use crate::{
    common,
    telemetry::{register_admin, rendered_metrics},
};

#[sqlx::test]
async fn failed_database_operations_increment_error_counters(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;
    let admin_email = "db-ops-failure-admin@example.com";
    let admin_cookie = register_admin(&app, &pool, admin_email).await;

    sqlx::query("drop table notes")
        .execute(&pool)
        .await
        .expect("drop notes table");
    sqlx::query("drop table instance_setup")
        .execute(&pool)
        .await
        .expect("drop instance setup table");

    let setup = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(setup.status, StatusCode::INTERNAL_SERVER_ERROR);
    let title = "Failing private title a1b2";
    let body_text = "Failing private body c3d4";
    let note = common::send(
        &app,
        common::notes::create_note_request(
            Some(&admin_cookie),
            common::notes::note_payload(title, body_text),
        ),
    )
    .await;
    assert_eq!(note.status, StatusCode::INTERNAL_SERVER_ERROR);
    let role = common::send(
        &app,
        common::management_api::create_role_request(
            Some(&admin_cookie),
            json!({ "name": "Failing private role", "permissions": ["notes:read"] }),
        ),
    )
    .await;
    assert_eq!(role.status, StatusCode::INTERNAL_SERVER_ERROR);

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    for name in ["setup_status", "notes_create", "rbac_role_create"] {
        let entry = operation(&body, name);
        assert!(
            entry["requests"].as_u64().is_some_and(|count| count >= 1),
            "operation {name} requests: {entry}"
        );
        assert_eq!(entry["errors"], 1, "operation {name} errors: {entry}");
    }

    let metrics = rendered_metrics(&monitoring);
    for name in ["setup_status", "notes_create", "rbac_role_create"] {
        let prefix = format!("database_operation_errors_total{{operation=\"{name}\"}} ");
        assert_eq!(
            metric_value(&metrics, &prefix),
            1.0,
            "unexpected error count for {name} in:\n{metrics}"
        );
    }
    let overview_text = overview.text();
    for secret in [
        admin_email,
        title,
        body_text,
        admin_cookie.as_str(),
        "Failing private role",
        "drop table",
        "select ",
    ] {
        assert!(
            !metrics.contains(secret),
            "sensitive value {secret:?} leaked into metrics:\n{metrics}"
        );
        assert!(
            !overview_text.contains(secret),
            "sensitive value {secret:?} leaked into overview:\n{overview_text}"
        );
    }
}

#[sqlx::test]
async fn session_cleanup_records_database_operation_success_and_failure(pool: PgPool) {
    let monitoring = Monitoring::with_pool(pool.clone());
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "db-ops-cleanup-admin@example.com").await;

    run_session_cleanup_cycle(&monitoring, || async { Ok::<(), &'static str>(()) }).await;
    run_session_cleanup_cycle(&monitoring, || async {
        Err::<(), &'static str>("private cleanup failure detail")
    })
    .await;

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let entry = operation(&body, "session_cleanup");
    assert_eq!(entry["requests"], 2);
    assert_eq!(entry["errors"], 1);
    assert_operation_entry(entry);

    let metrics = rendered_metrics(&monitoring);
    assert_eq!(
        metric_value(
            &metrics,
            "database_operation_duration_seconds_count{operation=\"session_cleanup\"} "
        ),
        2.0
    );
    assert_eq!(
        metric_value(
            &metrics,
            "database_operation_errors_total{operation=\"session_cleanup\"} "
        ),
        1.0
    );
    for text in [metrics.as_str(), overview.text().as_str()] {
        assert!(!text.contains("private cleanup failure detail"));
    }
}

#[sqlx::test]
async fn session_cleanup_operation_is_visible_before_any_cycle(pool: PgPool) {
    let monitoring = Monitoring::with_pool(pool.clone());
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "db-ops-cleanup-pending@example.com").await;

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let entry = operation(&body, "session_cleanup");
    assert_eq!(entry["requests"], 0);
    assert_eq!(entry["errors"], 0);
    assert_operation_entry(entry);
}
