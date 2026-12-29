use app_backend::{background::run_cleanup_cycle, features::monitoring::Monitoring};
use axum::http::StatusCode;
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;

use super::{assert_operation_entry, metric_value, operation};
use crate::{
    common,
    telemetry::{register_admin, rendered_metrics},
};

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

    {
        let (buffer, _guard) = common::logging::capture_logs();
        run_cleanup_cycle(&pool, &monitoring)
            .with_current_subscriber()
            .await;
        let logs = buffer.contents();
        assert!(
            logs.contains("session cleanup cycle failed"),
            "logs were: {logs}"
        );
        for secret in [
            "db-ops-unverified-admin@example.com",
            "db-ops-unverified-fail@example.com",
            admin_cookie.as_str(),
            common::VALID_PASSWORD,
        ] {
            assert!(!logs.contains(secret), "leaked {secret} in logs: {logs}");
        }
    }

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
