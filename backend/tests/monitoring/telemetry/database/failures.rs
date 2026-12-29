use app_backend::{
    background::{run_cleanup_cycle, run_session_cleanup_cycle},
    features::monitoring::Monitoring,
};
use axum::http::StatusCode;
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

    sqlx::query("drop table instance_setup")
        .execute(&pool)
        .await
        .expect("drop instance setup table");
    sqlx::query("drop table roles cascade")
        .execute(&pool)
        .await
        .expect("drop roles table");

    let setup = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(setup.status, StatusCode::INTERNAL_SERVER_ERROR);
    let role = common::send(
        &app,
        common::management_api::create_role_request(
            Some(&admin_cookie),
            json!({ "name": "Failing private role", "permissions": ["monitoring:read"] }),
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
    for name in ["setup_status", "rbac_role_create"] {
        let entry = operation(&body, name);
        assert!(
            entry["requests"].as_u64().is_some_and(|count| count >= 1),
            "operation {name} requests: {entry}"
        );
        assert_eq!(entry["errors"], 1, "operation {name} errors: {entry}");
    }

    let metrics = rendered_metrics(&monitoring);
    for name in ["setup_status", "rbac_role_create"] {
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
    let unverified = operation(&body, "unverified_users_cleanup");
    assert_eq!(unverified["requests"], 0);
    assert_eq!(unverified["errors"], 0);
    assert_operation_entry(unverified);
}

#[sqlx::test]
async fn unverified_users_cleanup_records_database_operation_success_and_failure(pool: PgPool) {
    let monitoring = Monitoring::with_pool(pool.clone());
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "db-ops-unverified-admin@example.com").await;

    let old = common::send(
        &app,
        common::register_request_from(
            common::ip(2),
            "db-ops-unverified-old@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(old.status, StatusCode::CREATED);
    let old_id =
        uuid::Uuid::parse_str(old.json()["id"].as_str().expect("user id")).expect("user UUID");
    sqlx::query("update users set created_at = now() - interval '25 hours' where id = $1")
        .bind(old_id)
        .execute(&pool)
        .await
        .expect("backdate old unverified user");

    run_cleanup_cycle(&pool, &monitoring).await;

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
    let body = overview.json();
    let unverified = operation(&body, "unverified_users_cleanup");
    assert_eq!(unverified["requests"], 1);
    assert_eq!(unverified["errors"], 0);
    assert_operation_entry(unverified);
    let session_cleanup = operation(&body, "session_cleanup");
    assert_eq!(session_cleanup["requests"], 1);
    assert_eq!(session_cleanup["errors"], 0);
    assert_eq!(body["background_tasks"][0]["status"], "healthy");
    let old_deleted: bool =
        sqlx::query_scalar("select not exists (select 1 from users where id = $1)")
            .bind(old_id)
            .fetch_one(&pool)
            .await
            .expect("old user deletion");
    assert!(old_deleted);
    let metrics = rendered_metrics(&monitoring);
    assert_eq!(
        metric_value(
            &metrics,
            "database_operation_duration_seconds_count{operation=\"unverified_users_cleanup\"} "
        ),
        1.0
    );
    assert_eq!(
        metric_value(
            &metrics,
            "database_operation_errors_total{operation=\"unverified_users_cleanup\"} "
        ),
        0.0
    );

    sqlx::query(
        r#"
        create function reject_user_delete() returns trigger
        language plpgsql
        as $$
        begin
            raise exception 'blocked user delete';
        end;
        $$;
        "#,
    )
    .execute(&pool)
    .await
    .expect("create trigger function");
    sqlx::query(
        "create trigger reject_user_delete before delete on users for each row execute function reject_user_delete()",
    )
    .execute(&pool)
    .await
    .expect("create delete trigger");

    let failure_target = common::send(
        &app,
        common::register_request_from(
            common::ip(3),
            "db-ops-unverified-fail@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(failure_target.status, StatusCode::CREATED);
    let failure_id = uuid::Uuid::parse_str(failure_target.json()["id"].as_str().expect("user id"))
        .expect("user UUID");
    sqlx::query("update users set created_at = now() - interval '25 hours' where id = $1")
        .bind(failure_id)
        .execute(&pool)
        .await
        .expect("backdate failure target");

    run_cleanup_cycle(&pool, &monitoring).await;

    let failed_overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(failed_overview.status, StatusCode::OK);
    let failed_body = failed_overview.json();
    let unverified = operation(&failed_body, "unverified_users_cleanup");
    assert_eq!(unverified["requests"], 2);
    assert_eq!(unverified["errors"], 1);
    let session_cleanup = operation(&failed_body, "session_cleanup");
    assert_eq!(session_cleanup["requests"], 2);
    assert_eq!(session_cleanup["errors"], 1);
    assert_eq!(failed_body["background_tasks"][0]["status"], "error");
    assert_eq!(
        failed_body["background_tasks"][0]["consecutive_failures"],
        1
    );
    let target_exists: bool =
        sqlx::query_scalar("select exists (select 1 from users where id = $1)")
            .bind(failure_id)
            .fetch_one(&pool)
            .await
            .expect("failure target exists");
    assert!(target_exists);

    let failed_metrics = rendered_metrics(&monitoring);
    assert_eq!(
        metric_value(
            &failed_metrics,
            "database_operation_duration_seconds_count{operation=\"unverified_users_cleanup\"} "
        ),
        2.0
    );
    assert_eq!(
        metric_value(
            &failed_metrics,
            "database_operation_errors_total{operation=\"unverified_users_cleanup\"} "
        ),
        1.0
    );
    assert_eq!(
        metric_value(
            &failed_metrics,
            "database_operation_errors_total{operation=\"session_cleanup\"} "
        ),
        1.0
    );
    for text in [failed_metrics.as_str(), failed_overview.text().as_str()] {
        assert!(!text.contains("blocked user delete"));
    }
}
