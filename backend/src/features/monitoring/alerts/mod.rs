use std::time::Duration;

use chrono::{DateTime, Utc};
use serde::Serialize;

use super::history::ratio;
use super::telemetry::{BackgroundTaskSnapshot, BackgroundTaskStatus};

pub(super) const HIGH_5XX_RATE: f64 = 0.05;
pub(super) const HIGH_P95_LATENCY_SECONDS: f64 = 1.0;
pub(super) const HIGH_POOL_UTILIZATION: f64 = 0.8;
pub(super) const HIGH_PROCESS_CPU_RATIO: f64 = 0.8;
pub(super) const BACKGROUND_TASK_STALE_AFTER: Duration = Duration::from_secs(2 * 60 * 60);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum AlertSeverity {
    Warning,
    Critical,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub(super) struct Alert {
    code: &'static str,
    severity: AlertSeverity,
    task: Option<&'static str>,
}

impl Alert {
    fn global(code: &'static str, severity: AlertSeverity) -> Self {
        Self {
            code,
            severity,
            task: None,
        }
    }

    fn for_task(code: &'static str, severity: AlertSeverity, task: &'static str) -> Self {
        Self {
            code,
            severity,
            task: Some(task),
        }
    }
}

pub(super) struct AlertInput<'a> {
    pub database_ready: bool,
    pub requests_total: u64,
    pub count_5xx: u64,
    pub p95_seconds: f64,
    pub pool_utilization: Option<f64>,
    pub cpu_ratio: Option<f64>,
    pub background_tasks: &'a [BackgroundTaskSnapshot],
    pub now: DateTime<Utc>,
}

pub(super) fn compute(input: AlertInput<'_>) -> Vec<Alert> {
    let mut alerts = Vec::new();
    if !input.database_ready {
        alerts.push(Alert::global(
            "database_unavailable",
            AlertSeverity::Critical,
        ));
    }
    for task in input.background_tasks {
        match task.status {
            BackgroundTaskStatus::Error => alerts.push(Alert::for_task(
                "background_task_failed",
                AlertSeverity::Critical,
                task.name,
            )),
            BackgroundTaskStatus::Healthy if is_stale(task, input.now) => {
                alerts.push(Alert::for_task(
                    "background_task_stale",
                    AlertSeverity::Critical,
                    task.name,
                ));
            }
            BackgroundTaskStatus::Pending | BackgroundTaskStatus::Healthy => {}
        }
    }
    if ratio(input.count_5xx, input.requests_total) > HIGH_5XX_RATE {
        alerts.push(Alert::global("high_5xx_rate", AlertSeverity::Warning));
    }
    if input.p95_seconds > HIGH_P95_LATENCY_SECONDS {
        alerts.push(Alert::global("high_latency_p95", AlertSeverity::Warning));
    }
    if input
        .pool_utilization
        .is_some_and(|value| value >= HIGH_POOL_UTILIZATION)
    {
        alerts.push(Alert::global(
            "high_database_pool_utilization",
            AlertSeverity::Warning,
        ));
    }
    if input
        .cpu_ratio
        .is_some_and(|value| value >= HIGH_PROCESS_CPU_RATIO)
    {
        alerts.push(Alert::global("high_process_cpu", AlertSeverity::Warning));
    }
    alerts
}

fn is_stale(task: &BackgroundTaskSnapshot, now: DateTime<Utc>) -> bool {
    task.last_success_at.is_some_and(|at| {
        (now - at)
            .to_std()
            .is_ok_and(|age| age > BACKGROUND_TASK_STALE_AFTER)
    })
}

#[cfg(test)]
mod tests;
