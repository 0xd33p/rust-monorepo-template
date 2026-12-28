use std::time::Duration;

use chrono::{DateTime, TimeZone, Utc};

use super::{Alert, AlertInput, AlertSeverity, BACKGROUND_TASK_STALE_AFTER, compute};
use crate::features::monitoring::telemetry::{
    BackgroundTaskSnapshot, BackgroundTaskStatus, SESSION_CLEANUP_TASK,
};

fn now() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 1, 1, 12, 0, 0)
        .single()
        .expect("valid timestamp")
}

fn healthy_task(last_success_at: DateTime<Utc>) -> BackgroundTaskSnapshot {
    BackgroundTaskSnapshot {
        name: SESSION_CLEANUP_TASK,
        status: BackgroundTaskStatus::Healthy,
        last_success_at: Some(last_success_at),
        last_duration: Some(Duration::from_millis(5)),
        consecutive_failures: 0,
    }
}

fn input<'a>(tasks: &'a [BackgroundTaskSnapshot]) -> AlertInput<'a> {
    AlertInput {
        database_ready: true,
        requests_total: 100,
        count_5xx: 0,
        p95_seconds: 0.25,
        pool_utilization: Some(0.25),
        cpu_ratio: Some(0.1),
        background_tasks: tasks,
        now: now(),
    }
}

#[test]
fn reports_database_unavailable_as_critical_and_clears_when_ready() {
    let alerts = compute(AlertInput {
        database_ready: false,
        ..input(&[])
    });
    assert_eq!(
        alerts,
        vec![Alert {
            code: "database_unavailable",
            severity: AlertSeverity::Critical,
            task: None,
        }]
    );
    assert!(compute(input(&[])).is_empty());
}

#[test]
fn reports_failed_and_stale_tasks_as_critical_and_clears_after_recovery() {
    let fresh = healthy_task(now() - chrono::Duration::seconds(30));
    let boundary = healthy_task(
        now()
            - chrono::Duration::from_std(BACKGROUND_TASK_STALE_AFTER)
                .expect("stale threshold fits chrono"),
    );
    assert!(compute(input(&[fresh, boundary])).is_empty());

    let stale = healthy_task(
        now()
            - chrono::Duration::from_std(BACKGROUND_TASK_STALE_AFTER + Duration::from_secs(1))
                .expect("stale threshold fits chrono"),
    );
    let mut failed = healthy_task(now());
    failed.status = BackgroundTaskStatus::Error;
    failed.consecutive_failures = 1;

    let alerts = compute(AlertInput {
        background_tasks: &[failed, stale],
        ..input(&[])
    });
    assert_eq!(
        alerts,
        vec![
            Alert {
                code: "background_task_failed",
                severity: AlertSeverity::Critical,
                task: Some(SESSION_CLEANUP_TASK),
            },
            Alert {
                code: "background_task_stale",
                severity: AlertSeverity::Critical,
                task: Some(SESSION_CLEANUP_TASK),
            },
        ]
    );

    let recovered = healthy_task(now());
    assert!(
        compute(AlertInput {
            background_tasks: &[recovered],
            ..input(&[])
        })
        .is_empty()
    );
}

#[test]
fn ignores_pending_background_task_without_last_success() {
    let pending = BackgroundTaskSnapshot {
        name: SESSION_CLEANUP_TASK,
        status: BackgroundTaskStatus::Pending,
        last_success_at: None,
        last_duration: None,
        consecutive_failures: 0,
    };
    assert!(
        compute(AlertInput {
            background_tasks: &[pending],
            ..input(&[])
        })
        .is_empty()
    );
}

#[test]
fn warns_strictly_above_http_5xx_and_p95_thresholds() {
    let at_boundary = compute(AlertInput {
        requests_total: 100,
        count_5xx: 5,
        p95_seconds: 1.0,
        ..input(&[])
    });
    assert!(at_boundary.is_empty());

    let above = compute(AlertInput {
        requests_total: 100,
        count_5xx: 6,
        p95_seconds: 1.001,
        ..input(&[])
    });
    assert_eq!(
        above
            .iter()
            .map(|alert| (alert.code, alert.severity))
            .collect::<Vec<_>>(),
        vec![
            ("high_5xx_rate", AlertSeverity::Warning),
            ("high_latency_p95", AlertSeverity::Warning),
        ]
    );

    let recovered = compute(AlertInput {
        requests_total: 100,
        count_5xx: 5,
        p95_seconds: 0.999,
        ..input(&[])
    });
    assert!(recovered.is_empty());
}

#[test]
fn warns_at_or_above_resource_thresholds_inclusive_boundary() {
    let below = compute(AlertInput {
        pool_utilization: Some(0.799),
        cpu_ratio: Some(0.799),
        ..input(&[])
    });
    assert!(below.is_empty());

    let unknown = compute(AlertInput {
        pool_utilization: None,
        cpu_ratio: None,
        ..input(&[])
    });
    assert!(unknown.is_empty());

    let at_boundary = compute(AlertInput {
        pool_utilization: Some(0.8),
        cpu_ratio: Some(0.8),
        ..input(&[])
    });
    assert_eq!(
        at_boundary
            .iter()
            .map(|alert| (alert.code, alert.severity))
            .collect::<Vec<_>>(),
        vec![
            ("high_database_pool_utilization", AlertSeverity::Warning),
            ("high_process_cpu", AlertSeverity::Warning),
        ]
    );

    let recovered = compute(AlertInput {
        pool_utilization: Some(0.5),
        cpu_ratio: Some(0.2),
        ..input(&[])
    });
    assert!(recovered.is_empty());
}

#[test]
fn orders_critical_alerts_before_warnings() {
    let mut failed = healthy_task(now());
    failed.status = BackgroundTaskStatus::Error;
    let alerts = compute(AlertInput {
        database_ready: false,
        requests_total: 10,
        count_5xx: 5,
        p95_seconds: 2.0,
        pool_utilization: Some(1.0),
        cpu_ratio: Some(1.0),
        background_tasks: &[failed],
        now: now(),
    });
    assert_eq!(
        alerts.iter().map(|alert| alert.code).collect::<Vec<_>>(),
        vec![
            "database_unavailable",
            "background_task_failed",
            "high_5xx_rate",
            "high_latency_p95",
            "high_database_pool_utilization",
            "high_process_cpu",
        ]
    );
}
