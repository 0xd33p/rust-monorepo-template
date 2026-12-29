use std::{sync::Arc, time::Duration};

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
    state::AppState,
};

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

pub async fn issue_after_registration(state: &AppState, user: &User) {
    let Some(mail) = state.mail.clone() else {
        tracing::warn!("email verification email skipped: SMTP is not configured");
        return;
    };

    let token = match generate_token() {
        Ok(token) => token,
        Err(_) => {
            tracing::error!("failed to generate email verification token");
            return;
        }
    };
    let token_hash = hash_token(&token);
    let expires_at = match state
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
    {
        Ok(Some(expires_at)) => expires_at,
        Ok(None) => return,
        Err(error) => {
            tracing::error!(error = %error, "failed to store email verification token");
            return;
        }
    };

    let link = verification_link(&state.app_origin, &token);
    let message = build_email(
        &user.email,
        &link,
        expires_at,
        state.email_verification.token_ttl,
    );
    let mailer = Arc::clone(&mail);
    tokio::spawn(
        async move {
            if mailer.send(message).await.is_err() {
                tracing::error!("email verification email delivery failed");
            }
        }
        .with_current_subscriber(),
    );
}

fn duration_secs(duration: Duration) -> i64 {
    i64::try_from(duration.as_secs()).unwrap_or(i64::MAX)
}
