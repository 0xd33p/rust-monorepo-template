use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;

#[derive(Debug)]
pub struct AppError {
    status: StatusCode,
    code: &'static str,
    message: String,
    field: Option<&'static str>,
}

impl AppError {
    fn new(status: StatusCode, code: &'static str, message: &'static str) -> Self {
        Self {
            status,
            code,
            message: message.to_owned(),
            field: None,
        }
    }

    pub fn bad_request() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "bad_request",
            "The request is invalid.",
        )
    }

    pub fn validation_error(field: &'static str) -> Self {
        Self::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_error",
            "The request contains invalid fields.",
        )
        .with_field(field)
    }

    pub fn email_taken() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "email_taken",
            "A user with this email already exists.",
        )
        .with_field("email")
    }

    pub fn role_name_taken() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "role_name_taken",
            "A role with this name already exists.",
        )
        .with_field("name")
    }

    pub fn builtin_role_immutable() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "builtin_role_immutable",
            "Built-in roles cannot be modified or deleted.",
        )
    }

    pub fn role_in_use() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "role_in_use",
            "The role is still assigned to a user.",
        )
    }

    pub fn last_admin_required() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "last_admin_required",
            "At least one user must retain roles:manage.",
        )
    }

    pub fn protected_owner() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "protected_owner",
            "The protected owner cannot be demoted or deleted.",
        )
    }

    pub fn unauthorized() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "Authentication is required.",
        )
    }

    pub fn invalid_credentials() -> Self {
        Self::new(
            StatusCode::UNAUTHORIZED,
            "invalid_credentials",
            "The email or password is incorrect.",
        )
    }

    pub fn invalid_reset_token() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "invalid_reset_token",
            "The reset token is invalid or has expired.",
        )
        .with_field("token")
    }

    pub fn invalid_verification_token() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "invalid_verification_token",
            "The verification token is invalid or has expired.",
        )
        .with_field("token")
    }

    pub fn invalid_current_password() -> Self {
        Self::new(
            StatusCode::BAD_REQUEST,
            "invalid_current_password",
            "The current password is incorrect.",
        )
        .with_field("current_password")
    }

    pub fn csrf_failed() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "csrf_failed",
            "The request could not be verified.",
        )
    }

    pub fn forbidden() -> Self {
        Self::new(
            StatusCode::FORBIDDEN,
            "forbidden",
            "You do not have permission to perform this action.",
        )
    }

    pub fn rate_limited() -> Self {
        Self::new(
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
            "Too many attempts. Please try again later.",
        )
    }

    pub fn setup_completed() -> Self {
        Self::new(
            StatusCode::CONFLICT,
            "setup_completed",
            "Setup has already been completed.",
        )
    }

    pub fn not_found() -> Self {
        Self::new(
            StatusCode::NOT_FOUND,
            "not_found",
            "The requested resource was not found.",
        )
    }

    pub fn method_not_allowed() -> Self {
        Self::new(
            StatusCode::METHOD_NOT_ALLOWED,
            "method_not_allowed",
            "The request method is not supported for this route.",
        )
    }

    pub fn service_unavailable() -> Self {
        Self::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "service_unavailable",
            "The service is temporarily unavailable.",
        )
    }

    pub fn internal() -> Self {
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "internal_error",
            "An unexpected error occurred.",
        )
    }

    pub fn with_field(mut self, field: &'static str) -> Self {
        self.field = Some(field);
        self
    }
}

#[derive(Serialize)]
struct ErrorEnvelope<'a> {
    error: ErrorDetail<'a>,
}

#[derive(Serialize)]
struct ErrorDetail<'a> {
    code: &'static str,
    message: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    field: Option<&'static str>,
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let body = ErrorEnvelope {
            error: ErrorDetail {
                code: self.code,
                message: &self.message,
                field: self.field,
            },
        };
        (self.status, Json(body)).into_response()
    }
}
