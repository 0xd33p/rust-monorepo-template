use std::time::Duration;

use chrono::{DateTime, Utc};

pub const SESSION_CLEANUP_TASK: &str = "session_cleanup";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AuthEvent {
    SignInSuccess,
    SignInFailure,
    SignInLockout,
    RateLimited,
    Registration,
    SetupCompleted,
    CsrfRejected,
}

impl AuthEvent {
    pub const ALL: [Self; 7] = [
        Self::SignInSuccess,
        Self::SignInFailure,
        Self::SignInLockout,
        Self::RateLimited,
        Self::Registration,
        Self::SetupCompleted,
        Self::CsrfRejected,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::SignInSuccess => "sign_in_success",
            Self::SignInFailure => "sign_in_failure",
            Self::SignInLockout => "sign_in_lockout",
            Self::RateLimited => "rate_limited",
            Self::Registration => "registration",
            Self::SetupCompleted => "setup_completed",
            Self::CsrfRejected => "csrf_rejected",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum BackgroundTaskStatus {
    Pending,
    Healthy,
    Error,
}

impl BackgroundTaskStatus {
    pub const ALL: [Self; 3] = [Self::Pending, Self::Healthy, Self::Error];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Healthy => "healthy",
            Self::Error => "error",
        }
    }
}

#[derive(Clone, Debug)]
pub struct BackgroundTaskSnapshot {
    pub name: &'static str,
    pub status: BackgroundTaskStatus,
    pub last_success_at: Option<DateTime<Utc>>,
    pub last_duration: Option<Duration>,
    pub consecutive_failures: u64,
}
