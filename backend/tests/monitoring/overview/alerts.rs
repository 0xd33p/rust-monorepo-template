use std::{sync::Arc, time::Duration};

use axum::http::StatusCode;
use chrono::{TimeZone, Utc};
use notes_backend::{
    background::run_session_cleanup_cycle,
    features::monitoring::{HistoryConfig, ManualClock, Monitoring, ProcessSample},
};
use serde_json::Value;
use sqlx::{PgPool, postgres::PgPoolOptions};

use super::register_admin;
use crate::common;

async fn overview_by_admin(app: &axum::Router, cookie: &str) -> common::TestResponse {
    let response = common::send(app, common::monitoring::overview_request(Some(cookie))).await;
    assert_eq!(response.status, StatusCode::OK);
    response
}

fn has_alert(body: &Value, code: &str, severity: &str, task: Option<&str>) -> bool {
    body["alerts"]
        .as_array()
        .expect("alerts array")
        .iter()
        .any(|alert| {
            alert["code"] == code
                && alert["severity"] == severity
                && task.is_none_or(|expected| alert["task"] == expected)
        })
}

fn has_background_alert(body: &Value) -> bool {
    body["alerts"]
        .as_array()
        .expect("alerts array")
        .iter()
        .any(|alert| {
            alert["code"]
                .as_str()
                .is_some_and(|code| code.starts_with("background_task_"))
        })
}

#[sqlx::test]
async fn overview_reports_process_cpu_warning_at_threshold(pool: PgPool) {
    let monitoring = Monitoring::with_process_sample(
        pool.clone(),
        ProcessSample {
            cpu_ratio: Some(0.8),
            ..ProcessSample::default()
        },
    );
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring).await;
    let admin = register_admin(&app, &pool, "alerts-cpu@example.com").await;

    let response = overview_by_admin(&app, &admin.cookie).await;
    let body = response.json();
    assert!(
        has_alert(&body, "high_process_cpu", "warning", None),
        "expected high_process_cpu warning: {}",
        body["alerts"]
    );
    assert_eq!(body["alerts"][0]["task"], Value::Null);
}

#[sqlx::test]
async fn overview_escalates_background_task_failure_and_staleness_and_recovers(pool: PgPool) {
    let start = Utc
        .with_ymd_and_hms(2026, 1, 1, 0, 0, 0)
        .single()
        .expect("valid timestamp");
    let clock = Arc::new(ManualClock::new(start));
    let monitoring =
        Monitoring::with_history(pool.clone(), HistoryConfig::new().with_clock(clock.clone()));
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring.clone()).await;
    let admin_cookie = register_admin(&app, &pool, "alerts-background@example.com").await;

    let pending = overview_by_admin(&app, &admin_cookie.cookie).await.json();
    assert!(
        !has_background_alert(&pending),
        "pending task should not alert: {}",
        pending["alerts"]
    );

    run_session_cleanup_cycle(&monitoring, || async {
        Err::<(), &'static str>("private cleanup failure detail")
    })
    .await;
    let failed_response = overview_by_admin(&app, &admin_cookie.cookie).await;
    let failed = failed_response.json();
    assert!(
        has_alert(
            &failed,
            "background_task_failed",
            "critical",
            Some("session_cleanup")
        ),
        "expected background_task_failed critical: {}",
        failed["alerts"]
    );
    assert!(
        !failed_response
            .text()
            .contains("private cleanup failure detail"),
        "cleanup error detail leaked into overview alerts"
    );

    run_session_cleanup_cycle(&monitoring, || async { Ok::<(), &'static str>(()) }).await;
    let recovered = overview_by_admin(&app, &admin_cookie.cookie).await.json();
    assert!(
        !has_background_alert(&recovered),
        "healthy fresh task should clear background alerts: {}",
        recovered["alerts"]
    );

    clock.advance(chrono::Duration::hours(2) + chrono::Duration::seconds(1));
    let stale = overview_by_admin(&app, &admin_cookie.cookie).await.json();
    assert!(
        has_alert(
            &stale,
            "background_task_stale",
            "critical",
            Some("session_cleanup")
        ),
        "expected background_task_stale critical: {}",
        stale["alerts"]
    );

    run_session_cleanup_cycle(&monitoring, || async { Ok::<(), &'static str>(()) }).await;
    let fresh = overview_by_admin(&app, &admin_cookie.cookie).await.json();
    assert!(
        !has_background_alert(&fresh),
        "new success should clear stale alert: {}",
        fresh["alerts"]
    );
}

#[sqlx::test]
async fn overview_warns_when_live_p95_latency_exceeds_one_second(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "alerts-p95@example.com").await;

    let mut lock = pool.begin().await.expect("begin notes lock transaction");
    sqlx::query("lock table notes in access exclusive mode")
        .execute(&mut *lock)
        .await
        .expect("lock notes table");
    let mut tasks = tokio::task::JoinSet::new();
    for index in 0..20 {
        let app = app.clone();
        let cookie = admin.cookie.clone();
        tasks.spawn(async move {
            let title = format!("P95 note {index}");
            common::send(
                &app,
                common::notes::create_note_request(
                    Some(&cookie),
                    common::notes::note_payload(&title, "body"),
                ),
            )
            .await
            .status
        });
    }
    tokio::time::sleep(Duration::from_millis(1100)).await;
    lock.rollback().await.expect("release notes lock");
    while let Some(result) = tasks.join_next().await {
        assert_eq!(result.expect("request task"), StatusCode::CREATED);
    }

    let body = overview_by_admin(&app, &admin.cookie).await.json();
    assert!(
        has_alert(&body, "high_latency_p95", "warning", None),
        "expected high_latency_p95 warning: {}",
        body["alerts"]
    );
    assert!(
        body["http"]["latency_ms"]["p95"]
            .as_f64()
            .is_some_and(|value| value > 1000.0),
        "expected live p95 above one second: {}",
        body["http"]
    );
}

#[sqlx::test]
async fn overview_warns_when_live_5xx_rate_exceeds_five_percent(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "alerts-5xx@example.com").await;
    let secret_title = "Alert private title 7f42";
    let secret_body = "Alert private body 9c81";

    sqlx::query("drop table notes")
        .execute(&pool)
        .await
        .expect("drop notes table");
    let failed = common::send(
        &app,
        common::notes::create_note_request(
            Some(&admin.cookie),
            common::notes::note_payload(secret_title, secret_body),
        ),
    )
    .await;
    assert_eq!(failed.status, StatusCode::INTERNAL_SERVER_ERROR);

    let response = overview_by_admin(&app, &admin.cookie).await;
    let body = response.json();
    assert!(
        has_alert(&body, "high_5xx_rate", "warning", None),
        "expected high_5xx_rate warning: {}",
        body["alerts"]
    );
    let text = response.text();
    for secret in [
        "alerts-5xx@example.com",
        admin.cookie.as_str(),
        secret_title,
        secret_body,
    ] {
        assert!(
            !text.contains(secret),
            "sensitive value {secret:?} leaked into alerts overview: {text}"
        );
    }
}

#[sqlx::test]
async fn overview_warns_on_pool_utilization_and_clears_when_pressure_drops(pool: PgPool) {
    let alert_pool = PgPoolOptions::new()
        .max_connections(5)
        .connect_with(pool.connect_options().as_ref().clone())
        .await
        .expect("alert pool connects");
    let monitoring = Monitoring::with_pool(alert_pool.clone());
    let app = common::setup_with_monitoring_instance(pool.clone(), monitoring).await;
    let admin = register_admin(&app, &pool, "alerts-pool@example.com").await;

    let mut held = Vec::new();
    for _ in 0..4 {
        held.push(alert_pool.acquire().await.expect("held pool connection"));
    }
    let high = overview_by_admin(&app, &admin.cookie).await.json();
    assert!(
        has_alert(&high, "high_database_pool_utilization", "warning", None),
        "expected high_database_pool_utilization warning: {}",
        high["alerts"]
    );

    let released = held.pop().expect("held connection");
    let _ = released.close().await;
    let low = overview_by_admin(&app, &admin.cookie).await.json();
    assert!(
        !low["alerts"]
            .as_array()
            .expect("alerts")
            .iter()
            .any(|alert| alert["code"] == "high_database_pool_utilization"),
        "dropping pool usage should clear warning: {}",
        low["alerts"]
    );
}
