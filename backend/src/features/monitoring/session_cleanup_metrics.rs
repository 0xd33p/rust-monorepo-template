use std::{sync::Mutex, time::Duration};

use chrono::{DateTime, Utc};
use prometheus::{
    GaugeVec, IntGaugeVec, Registry, register_gauge_vec_with_registry,
    register_int_gauge_vec_with_registry,
};

use super::telemetry::{BackgroundTaskSnapshot, BackgroundTaskStatus, SESSION_CLEANUP_TASK};

pub(super) struct SessionCleanupMetrics {
    last_success_timestamp_seconds: GaugeVec,
    duration_seconds: GaugeVec,
    consecutive_failures: IntGaugeVec,
    status: IntGaugeVec,
    state: Mutex<BackgroundTaskSnapshot>,
}

impl SessionCleanupMetrics {
    pub(super) fn new(registry: &Registry) -> Result<Self, prometheus::Error> {
        let last_success_timestamp_seconds = register_gauge_vec_with_registry!(
            "background_task_last_success_timestamp_seconds",
            "Unix timestamp of the last successful background task cycle.",
            &["task"],
            registry
        )?;
        let duration_seconds = register_gauge_vec_with_registry!(
            "background_task_duration_seconds",
            "Duration of the last completed background task cycle.",
            &["task"],
            registry
        )?;
        let consecutive_failures = register_int_gauge_vec_with_registry!(
            "background_task_consecutive_failures",
            "Consecutive failed background task cycles.",
            &["task"],
            registry
        )?;
        let status = register_int_gauge_vec_with_registry!(
            "background_task_status",
            "Current background task status.",
            &["task", "status"],
            registry
        )?;

        let metrics = Self {
            last_success_timestamp_seconds,
            duration_seconds,
            consecutive_failures,
            status,
            state: Mutex::new(BackgroundTaskSnapshot {
                name: SESSION_CLEANUP_TASK,
                status: BackgroundTaskStatus::Pending,
                last_success_at: None,
                last_duration: None,
                consecutive_failures: 0,
            }),
        };
        metrics.publish(&metrics.lock());
        Ok(metrics)
    }

    pub(super) fn record_success(&self, at: DateTime<Utc>, duration: Duration) {
        let mut state = self.lock();
        state.status = BackgroundTaskStatus::Healthy;
        state.last_success_at = Some(at);
        state.last_duration = Some(duration);
        state.consecutive_failures = 0;
        self.publish(&state);
    }

    pub(super) fn record_failure(&self, duration: Duration) {
        let mut state = self.lock();
        state.status = BackgroundTaskStatus::Error;
        state.last_duration = Some(duration);
        state.consecutive_failures = state.consecutive_failures.saturating_add(1);
        self.publish(&state);
    }

    pub(super) fn snapshot(&self) -> BackgroundTaskSnapshot {
        self.lock().clone()
    }

    fn publish(&self, state: &BackgroundTaskSnapshot) {
        if let Some(at) = state.last_success_at {
            self.last_success_timestamp_seconds
                .with_label_values(&[SESSION_CLEANUP_TASK])
                .set(at.timestamp_millis() as f64 / 1000.0);
        }
        if let Some(duration) = state.last_duration {
            self.duration_seconds
                .with_label_values(&[SESSION_CLEANUP_TASK])
                .set(duration.as_secs_f64());
        }
        self.consecutive_failures
            .with_label_values(&[SESSION_CLEANUP_TASK])
            .set(state.consecutive_failures as i64);
        for status in BackgroundTaskStatus::ALL {
            let active = i64::from(status == state.status);
            self.status
                .with_label_values(&[SESSION_CLEANUP_TASK, status.as_str()])
                .set(active);
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, BackgroundTaskSnapshot> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}
