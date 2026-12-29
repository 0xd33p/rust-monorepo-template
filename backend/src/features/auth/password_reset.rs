use std::{sync::Arc, time::Duration};

use axum::{Router, extract::State, http::StatusCode, routing::post};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;
use uuid::Uuid;

use super::{user, validation};
use crate::{
    error::AppError, extract::ApiJson, features::monitoring::TemplateDatabaseOperation,
    mail::MailMessage, state::AppState,
};

const TOKEN_BYTES: usize = 32;

#[derive(Deserialize)]
struct ForgotPasswordRequest {
    email: String,
}

pub fn routes() -> Router<AppState> {
    Router::new().route("/auth/password/forgot", post(request_reset))
}

async fn request_reset(
    State(state): State<AppState>,
    ApiJson(payload): ApiJson<ForgotPasswordRequest>,
) -> Result<StatusCode, AppError> {
    let email = validation::normalize_email(&payload.email)
        .ok_or_else(|| AppError::validation_error("email"))?;
    let mail = state
        .mail
        .clone()
        .ok_or_else(AppError::service_unavailable)?;

    let user = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthUserLookup,
            user::find_by_email(&state.pool, &email),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to look up user for password reset");
            AppError::internal()
        })?;

    let Some(user) = user else {
        return Ok(StatusCode::NO_CONTENT);
    };

    let token = generate_token().map_err(|_| {
        tracing::error!("failed to generate password reset token");
        AppError::internal()
    })?;
    let token_hash = hash_token(&token);
    let expires_at = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthPasswordForgot,
            store_token(
                &state.pool,
                user.id,
                &token_hash,
                duration_secs(state.password_reset.token_ttl),
                duration_secs(state.password_reset.cooldown),
            ),
        )
        .await
        .map_err(|error| {
            tracing::error!(error = %error, "failed to store password reset token");
            AppError::internal()
        })?;

    if let Some(expires_at) = expires_at {
        let reset_link = reset_link(&state.app_origin, &token);
        let message = build_email(
            &user.email,
            &reset_link,
            expires_at,
            state.password_reset.token_ttl,
        );
        let mailer = Arc::clone(&mail);
        tokio::spawn(
            async move {
                if mailer.send(message).await.is_err() {
                    tracing::error!("password reset email delivery failed");
                }
            }
            .with_current_subscriber(),
        );
    }

    Ok(StatusCode::NO_CONTENT)
}

pub fn generate_token() -> Result<String, getrandom::Error> {
    let mut bytes = [0u8; TOKEN_BYTES];
    getrandom::fill(&mut bytes)?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub fn reset_link(app_origin: &str, token: &str) -> String {
    format!("{app_origin}/reset-password#token={token}")
}

pub fn build_email(
    to: &str,
    reset_link: &str,
    expires_at: DateTime<Utc>,
    token_ttl: Duration,
) -> MailMessage {
    let validity = format_duration_vi(token_ttl);
    let expires_at = expires_at.format("%Y-%m-%d %H:%M:%S UTC");
    let body = format!(
        "Xin chào,\n\nChúng tôi đã nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn.\n\nMở liên kết sau để đặt lại mật khẩu:\n{reset_link}\n\nLiên kết này có hiệu lực trong {validity} và hết hạn lúc {expires_at}.\nNếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.\n\nTrân trọng.\n"
    );
    MailMessage {
        to: to.to_owned(),
        subject: "Đặt lại mật khẩu tài khoản của bạn".to_owned(),
        body,
    }
}

pub async fn store_token(
    pool: &PgPool,
    user_id: Uuid,
    token_hash: &str,
    token_ttl_secs: i64,
    cooldown_secs: i64,
) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
    let expires_at = sqlx::query_scalar!(
        r#"
        insert into password_reset_tokens (user_id, token_hash, created_at, expires_at)
        values (
            $1,
            $2,
            now(),
            now() + ($3::bigint::double precision * interval '1 second')
        )
        on conflict (user_id) do update
        set token_hash = excluded.token_hash,
            created_at = excluded.created_at,
            expires_at = excluded.expires_at
        where password_reset_tokens.created_at
            <= now() - ($4::bigint::double precision * interval '1 second')
        returning expires_at as "expires_at: DateTime<Utc>"
        "#,
        user_id,
        token_hash,
        token_ttl_secs,
        cooldown_secs
    )
    .fetch_optional(pool)
    .await?;
    Ok(expires_at)
}

pub async fn delete_expired_tokens(pool: &PgPool) -> Result<u64, sqlx::Error> {
    let result = sqlx::query!("delete from password_reset_tokens where expires_at <= now()")
        .execute(pool)
        .await?;
    Ok(result.rows_affected())
}

fn duration_secs(duration: Duration) -> i64 {
    i64::try_from(duration.as_secs()).unwrap_or(i64::MAX)
}

fn format_duration_vi(duration: Duration) -> String {
    let seconds = duration.as_secs();
    if seconds >= 3600 && seconds.is_multiple_of(3600) {
        format!("{} giờ", seconds / 3600)
    } else if seconds >= 60 && seconds.is_multiple_of(60) {
        format!("{} phút", seconds / 60)
    } else {
        format!("{seconds} giây")
    }
}
