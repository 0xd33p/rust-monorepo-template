use chrono::SecondsFormat;
use serde::Serialize;

use super::super::round;
use super::super::{
    Monitoring,
    telemetry::{AuthEvent, BackgroundTaskSnapshot},
};

#[derive(Serialize)]
pub(super) struct AuthTelemetry {
    sign_in_success: u64,
    sign_in_failure: u64,
    sign_in_lockout: u64,
    rate_limited: u64,
    registration: u64,
    setup_completed: u64,
    csrf_rejected: u64,
}

impl AuthTelemetry {
    pub(super) fn from_monitoring(monitoring: &Monitoring) -> Self {
        Self {
            sign_in_success: monitoring.auth_count(AuthEvent::SignInSuccess),
            sign_in_failure: monitoring.auth_count(AuthEvent::SignInFailure),
            sign_in_lockout: monitoring.auth_count(AuthEvent::SignInLockout),
            rate_limited: monitoring.auth_count(AuthEvent::RateLimited),
            registration: monitoring.auth_count(AuthEvent::Registration),
            setup_completed: monitoring.auth_count(AuthEvent::SetupCompleted),
            csrf_rejected: monitoring.auth_count(AuthEvent::CsrfRejected),
        }
    }
}

#[derive(Serialize)]
pub(super) struct BackgroundTaskTelemetry {
    name: &'static str,
    status: &'static str,
    last_success_at: Option<String>,
    last_duration_ms: Option<f64>,
    consecutive_failures: u64,
}

impl BackgroundTaskTelemetry {
    pub(super) fn from_snapshot(snapshot: &BackgroundTaskSnapshot) -> Self {
        Self {
            name: snapshot.name,
            status: snapshot.status.as_str(),
            last_success_at: snapshot
                .last_success_at
                .map(|at| at.to_rfc3339_opts(SecondsFormat::Millis, true)),
            last_duration_ms: snapshot
                .last_duration
                .map(|duration| round(duration.as_secs_f64() * 1000.0, 3)),
            consecutive_failures: snapshot.consecutive_failures,
        }
    }
}
