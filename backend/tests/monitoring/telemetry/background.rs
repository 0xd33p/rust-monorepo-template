use std::{sync::Arc, time::Duration};

use axum::http::StatusCode;
use chrono::{TimeZone, Utc};
use notes_backend::{
    background::{BackgroundTasks, run_session_cleanup_cycle, spawn_session_cleanup},
    features::monitoring::{HistoryConfig, ManualClock, Monitoring},
};
use sqlx::PgPool;

use super::{register_admin, rendered_metrics};
use crate::common;

async fn overview_by_admin(app: &axum::Router, cookie: &str) -> serde_json::Value {
    let response = common::send(app, common::monitoring::overview_request(Some(cookie))).await;
    assert_eq!(response.status, StatusCode::OK);
    response.json()
}

#[sqlx::test]
async fn session_cleanup_reports_pending_success_failure_and_recovery(pool: PgPool) {
    let start = Utc
        .with_ymd_and_hms(2026, 1, 1, 0, 0, 0)
        .single()
        .expect("valid timestamp");
    let clock = Arc::new(ManualClock::new(start));
    let monitoring =
        Monitoring::with_history(pool.clone(), HistoryConfig::new().with_clock(clock.clone()));
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "cleanup-admin@example.com").await;

    let pending = overview_by_admin(&app, &admin_cookie).await;
    let tasks = pending["background_tasks"]
        .as_array()
        .expect("background_tasks");
    assert_eq!(tasks.len(), 1);
    assert_eq!(tasks[0]["name"], "session_cleanup");
    assert_eq!(tasks[0]["status"], "pending");
    assert!(tasks[0]["last_success_at"].is_null());
    assert!(tasks[0]["last_duration_ms"].is_null());
    assert_eq!(tasks[0]["consecutive_failures"], 0);
    let initial_metrics = rendered_metrics(&monitoring);
    assert!(
        initial_metrics
            .contains("background_task_status{status=\"pending\",task=\"session_cleanup\"} 1"),
        "metrics:\n{initial_metrics}"
    );
    assert!(
        initial_metrics
            .contains("background_task_status{status=\"healthy\",task=\"session_cleanup\"} 0"),
        "metrics:\n{initial_metrics}"
    );
    assert!(
        !initial_metrics.contains("background_task_last_success_timestamp_seconds{"),
        "pending cleanup should not report a last success timestamp:\n{initial_metrics}"
    );

    run_session_cleanup_cycle(&monitoring, || async { Ok::<(), &'static str>(()) }).await;

    let healthy = overview_by_admin(&app, &admin_cookie).await;
    let task = &healthy["background_tasks"][0];
    assert_eq!(task["status"], "healthy");
    assert_eq!(task["last_success_at"], "2026-01-01T00:00:00.000Z");
    assert_eq!(task["consecutive_failures"], 0);
    assert!(
        task["last_duration_ms"]
            .as_f64()
            .is_some_and(|value| value >= 0.0),
        "last_duration_ms: {task}"
    );
    let healthy_metrics = rendered_metrics(&monitoring);
    for expected in [
        "background_task_status{status=\"healthy\",task=\"session_cleanup\"} 1",
        "background_task_status{status=\"pending\",task=\"session_cleanup\"} 0",
        "background_task_status{status=\"error\",task=\"session_cleanup\"} 0",
        "background_task_last_success_timestamp_seconds{task=\"session_cleanup\"} 1767225600",
        "background_task_consecutive_failures{task=\"session_cleanup\"} 0",
        "background_task_duration_seconds{task=\"session_cleanup\"} ",
    ] {
        assert!(
            healthy_metrics.contains(expected),
            "missing {expected:?} in:\n{healthy_metrics}"
        );
    }

    clock.advance(chrono::Duration::minutes(2));
    run_session_cleanup_cycle(&monitoring, || async {
        Err::<(), &'static str>("database unavailable")
    })
    .await;

    let failed = overview_by_admin(&app, &admin_cookie).await;
    let task = &failed["background_tasks"][0];
    assert_eq!(task["status"], "error");
    assert_eq!(task["consecutive_failures"], 1);
    assert_eq!(task["last_success_at"], "2026-01-01T00:00:00.000Z");
    let failed_metrics = rendered_metrics(&monitoring);
    assert!(
        failed_metrics
            .contains("background_task_status{status=\"error\",task=\"session_cleanup\"} 1"),
        "metrics:\n{failed_metrics}"
    );
    assert!(
        failed_metrics.contains("background_task_consecutive_failures{task=\"session_cleanup\"} 1"),
        "metrics:\n{failed_metrics}"
    );

    run_session_cleanup_cycle(&monitoring, || async {
        Err::<(), &'static str>("database still unavailable")
    })
    .await;
    let repeated = overview_by_admin(&app, &admin_cookie).await;
    assert_eq!(repeated["background_tasks"][0]["status"], "error");
    assert_eq!(repeated["background_tasks"][0]["consecutive_failures"], 2);
    assert!(
        rendered_metrics(&monitoring)
            .contains("background_task_consecutive_failures{task=\"session_cleanup\"} 2"),
        "expected 2 consecutive failures"
    );

    clock.advance(chrono::Duration::minutes(3));
    run_session_cleanup_cycle(&monitoring, || async { Ok::<(), &'static str>(()) }).await;
    let recovered = overview_by_admin(&app, &admin_cookie).await;
    let task = &recovered["background_tasks"][0];
    assert_eq!(task["status"], "healthy");
    assert_eq!(task["consecutive_failures"], 0);
    assert_eq!(task["last_success_at"], "2026-01-01T00:05:00.000Z");
}

#[sqlx::test]
async fn spawned_session_cleanup_task_records_a_successful_cycle(pool: PgPool) {
    let monitoring = Monitoring::with_pool(pool.clone());
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "spawned-cleanup-admin@example.com").await;

    let mut tasks = BackgroundTasks::new();
    spawn_session_cleanup(&mut tasks, pool, monitoring, Duration::from_millis(10));

    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
    let mut status = String::new();
    while tokio::time::Instant::now() < deadline {
        let body = overview_by_admin(&app, &admin_cookie).await;
        status = body["background_tasks"][0]["status"]
            .as_str()
            .expect("background status")
            .to_owned();
        if status == "healthy" {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert_eq!(status, "healthy", "cleanup task should complete a cycle");
    tokio::time::timeout(Duration::from_secs(1), tasks.abort_all())
        .await
        .expect("cleanup task stops promptly");
}
