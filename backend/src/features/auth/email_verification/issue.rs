use std::sync::Arc;

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use tracing::instrument::WithSubscriber;
use uuid::Uuid;

use super::{
    mail::build_email,
    token::{generate_token, hash_token, verification_link},
};
use crate::{
    features::{auth::User, monitoring::TemplateDatabaseOperation},
    mail::{MailSender, duration_secs},
    state::AppState,
};

pub(super) enum IssueError {
    Generate,
    Store(sqlx::Error),
}

pub(super) fn log_issue_failure(error: &IssueError) {
    match error {
        IssueError::Generate => tracing::error!("failed to generate email verification token"),
        IssueError::Store(error) => {
            tracing::error!(error = %error, "failed to store email verification token");
        }
    }
}

pub(super) async fn store_token(
    pool: &PgPool,
    user_id: Uuid,
    token_hash: &str,
    token_ttl_secs: i64,
    cooldown_secs: i64,
) -> Result<Option<DateTime<Utc>>, sqlx::Error> {
    let expires_at = sqlx::query_scalar!(
        r#"
        insert into email_verification_tokens (user_id, token_hash, created_at, expires_at)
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
        where email_verification_tokens.created_at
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

pub(super) async fn issue_and_send(
    state: &AppState,
    user: &User,
    mail: Arc<dyn MailSender>,
) -> Result<(), IssueError> {
    let token = generate_token().map_err(|_| IssueError::Generate)?;
    let token_hash = hash_token(&token);
    let expires_at = state
        .monitoring
        .time_database_operation(
            TemplateDatabaseOperation::AuthEmailVerificationIssue,
            store_token(
                &state.pool,
                user.id,
                &token_hash,
                duration_secs(state.email_verification.token_ttl),
                duration_secs(state.email_verification.cooldown),
            ),
        )
        .await
        .map_err(IssueError::Store)?;
    let Some(expires_at) = expires_at else {
        return Ok(());
    };

    let link = verification_link(&state.app_origin, &token);
    let message = build_email(
        &user.email,
        &link,
        expires_at,
        state.email_verification.token_ttl,
    );
    tokio::spawn(
        async move {
            if mail.send(message).await.is_err() {
                tracing::error!("email verification email delivery failed");
            }
        }
        .with_current_subscriber(),
    );
    Ok(())
}

pub async fn issue_after_registration(state: &AppState, user: &User) {
    let Some(mail) = state.mail.clone() else {
        tracing::warn!("email verification email skipped: SMTP is not configured");
        return;
    };
    if let Err(error) = issue_and_send(state, user, mail).await {
        log_issue_failure(&error);
    }
}
