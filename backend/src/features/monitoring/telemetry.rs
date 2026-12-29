use std::time::Duration;

use chrono::{DateTime, Utc};

use crate::product::ProductDatabaseOperation;

pub const SESSION_CLEANUP_TASK: &str = "session_cleanup";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum TemplateDatabaseOperation {
    AuthUserLookup,
    AuthSessionLookup,
    AuthThrottleCheck,
    AuthThrottleClear,
    AuthThrottleRecord,
    AuthRegister,
    AuthPasswordForgot,
    AuthPasswordReset,
    AuthPasswordChange,
    AuthEmailVerificationIssue,
    AuthEmailVerificationVerify,
    SetupStatus,
    SetupComplete,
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
    UnverifiedUsersCleanup,
}

impl TemplateDatabaseOperation {
    pub const ALL: [Self; 25] = [
        Self::AuthUserLookup,
        Self::AuthSessionLookup,
        Self::AuthThrottleCheck,
        Self::AuthThrottleClear,
        Self::AuthThrottleRecord,
        Self::AuthRegister,
        Self::AuthPasswordForgot,
        Self::AuthPasswordReset,
        Self::AuthPasswordChange,
        Self::AuthEmailVerificationIssue,
        Self::AuthEmailVerificationVerify,
        Self::SetupStatus,
        Self::SetupComplete,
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
        Self::UnverifiedUsersCleanup,
    ];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::AuthUserLookup => "auth_user_lookup",
            Self::AuthSessionLookup => "auth_session_lookup",
            Self::AuthThrottleCheck => "auth_throttle_check",
            Self::AuthThrottleClear => "auth_throttle_clear",
            Self::AuthThrottleRecord => "auth_throttle_record",
            Self::AuthRegister => "auth_register",
            Self::AuthPasswordForgot => "auth_password_forgot",
            Self::AuthPasswordReset => "auth_password_reset",
            Self::AuthPasswordChange => "auth_password_change",
            Self::AuthEmailVerificationIssue => "auth_email_verification_issue",
            Self::AuthEmailVerificationVerify => "auth_email_verification_verify",
            Self::SetupStatus => "setup_status",
            Self::SetupComplete => "setup_complete",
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
            Self::UnverifiedUsersCleanup => "unverified_users_cleanup",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum DatabaseOperation {
    Template(TemplateDatabaseOperation),
    Product(ProductDatabaseOperation),
}

impl DatabaseOperation {
    pub const ALL: [Self; OPERATION_COUNT] = combine_operations();

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Template(operation) => operation.as_str(),
            Self::Product(operation) => operation.as_str(),
        }
    }

    pub(crate) fn from_label(label: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|operation| operation.as_str() == label)
    }
}

impl From<TemplateDatabaseOperation> for DatabaseOperation {
    fn from(operation: TemplateDatabaseOperation) -> Self {
        Self::Template(operation)
    }
}

impl From<ProductDatabaseOperation> for DatabaseOperation {
    fn from(operation: ProductDatabaseOperation) -> Self {
        Self::Product(operation)
    }
}

const TEMPLATE_OPERATION_COUNT: usize = TemplateDatabaseOperation::ALL.len();
const PRODUCT_OPERATION_COUNT: usize = ProductDatabaseOperation::ALL.len();
const OPERATION_COUNT: usize = TEMPLATE_OPERATION_COUNT + PRODUCT_OPERATION_COUNT;

const _: () = assert_operation_labels_are_unique();

const fn assert_operation_labels_are_unique() {
    let operations = DatabaseOperation::ALL;
    let mut index = 0;
    while index < OPERATION_COUNT {
        let mut other = index + 1;
        while other < OPERATION_COUNT {
            if labels_equal(
                operations[index].as_str().as_bytes(),
                operations[other].as_str().as_bytes(),
            ) {
                panic!("database operation labels must be unique");
            }
            other += 1;
        }
        index += 1;
    }
}

const fn labels_equal(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    let mut index = 0;
    while index < left.len() {
        if left[index] != right[index] {
            return false;
        }
        index += 1;
    }
    true
}

const fn combine_operations() -> [DatabaseOperation; OPERATION_COUNT] {
    let template = TemplateDatabaseOperation::ALL;
    let product = ProductDatabaseOperation::ALL;
    let mut combined =
        [DatabaseOperation::Template(TemplateDatabaseOperation::AuthUserLookup); OPERATION_COUNT];

    let mut template_index = 0;
    while template_index < TEMPLATE_OPERATION_COUNT {
        combined[template_index] = DatabaseOperation::Template(template[template_index]);
        template_index += 1;
    }

    let mut product_index = 0;
    while product_index < PRODUCT_OPERATION_COUNT {
        combined[TEMPLATE_OPERATION_COUNT + product_index] =
            DatabaseOperation::Product(product[product_index]);
        product_index += 1;
    }

    combined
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
