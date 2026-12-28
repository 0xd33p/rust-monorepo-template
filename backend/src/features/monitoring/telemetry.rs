use std::time::Duration;

use chrono::{DateTime, Utc};

pub const SESSION_CLEANUP_TASK: &str = "session_cleanup";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum DatabaseOperation {
    AuthUserLookup,
    AuthSessionLookup,
    AuthThrottleCheck,
    AuthThrottleClear,
    AuthThrottleRecord,
    AuthRegister,
    SetupStatus,
    SetupComplete,
    NotesList,
    NotesCreate,
    NotesDelete,
    RbacPermissionCheck,
    RbacEffectivePermissions,
    RbacPermissionList,
    RbacRoleList,
    RbacRoleCreate,
    RbacRoleUpdate,
    RbacRoleDelete,
    RbacUserSearch,
    RbacUserRolesReplace,
    RbacUserDeleteCheck,
    SessionCleanup,
}

impl DatabaseOperation {
    pub const ALL: [Self; 22] = [
        Self::AuthUserLookup,
        Self::AuthSessionLookup,
        Self::AuthThrottleCheck,
        Self::AuthThrottleClear,
        Self::AuthThrottleRecord,
        Self::AuthRegister,
        Self::SetupStatus,
        Self::SetupComplete,
        Self::NotesList,
        Self::NotesCreate,
        Self::NotesDelete,
        Self::RbacPermissionCheck,
        Self::RbacEffectivePermissions,
        Self::RbacPermissionList,
        Self::RbacRoleList,
        Self::RbacRoleCreate,
        Self::RbacRoleUpdate,
        Self::RbacRoleDelete,
        Self::RbacUserSearch,
        Self::RbacUserRolesReplace,
        Self::RbacUserDeleteCheck,
        Self::SessionCleanup,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AuthUserLookup => "auth_user_lookup",
            Self::AuthSessionLookup => "auth_session_lookup",
            Self::AuthThrottleCheck => "auth_throttle_check",
            Self::AuthThrottleClear => "auth_throttle_clear",
            Self::AuthThrottleRecord => "auth_throttle_record",
            Self::AuthRegister => "auth_register",
            Self::SetupStatus => "setup_status",
            Self::SetupComplete => "setup_complete",
            Self::NotesList => "notes_list",
            Self::NotesCreate => "notes_create",
            Self::NotesDelete => "notes_delete",
            Self::RbacPermissionCheck => "rbac_permission_check",
            Self::RbacEffectivePermissions => "rbac_effective_permissions",
            Self::RbacPermissionList => "rbac_permission_list",
            Self::RbacRoleList => "rbac_role_list",
            Self::RbacRoleCreate => "rbac_role_create",
            Self::RbacRoleUpdate => "rbac_role_update",
            Self::RbacRoleDelete => "rbac_role_delete",
            Self::RbacUserSearch => "rbac_user_search",
            Self::RbacUserRolesReplace => "rbac_user_roles_replace",
            Self::RbacUserDeleteCheck => "rbac_user_delete_check",
            Self::SessionCleanup => "session_cleanup",
        }
    }

    pub(crate) fn from_label(label: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|operation| operation.as_str() == label)
    }
}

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
