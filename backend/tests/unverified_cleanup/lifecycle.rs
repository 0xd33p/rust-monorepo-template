use std::sync::Arc;

use app_backend::{
    background::run_cleanup_cycle, config::EmailVerificationConfig,
    features::monitoring::Monitoring, mail::MailSender,
};
use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use common::mail::CaptureMailer;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{
        DEPENDENTS, VERIFICATION_TOKENS, backdate_user_created_at, count, register, user_exists,
    },
};

#[sqlx::test]
async fn cleanup_deletes_unverified_users_at_or_past_24_hours_only(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (past_id, _) = register(&app, "past-24h@example.com", 2).await;
    let (boundary_id, _) = register(&app, "boundary-24h@example.com", 3).await;
    let (young_id, _) = register(&app, "young-23h59m@example.com", 4).await;
    let (verified_id, _) = register(&app, "old-verified@example.com", 5).await;

    sqlx::query(
        "update users set email_verified_at = now(), created_at = now() - interval '72 hours' where id = $1",
    )
    .bind(verified_id)
    .execute(&pool)
    .await
    .expect("verify old user");
    backdate_user_created_at(&pool, past_id, "24 hours 1 minute").await;
    backdate_user_created_at(&pool, boundary_id, "24 hours").await;
    backdate_user_created_at(&pool, young_id, "23 hours 59 minutes").await;

    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;

    assert!(
        !user_exists(&pool, past_id).await,
        "unverified User 24 hours 1 minute old must be deleted"
    );
    assert!(
        !user_exists(&pool, boundary_id).await,
        "unverified User exactly 24 hours old must be deleted at the inclusive boundary"
    );
    assert!(
        user_exists(&pool, young_id).await,
        "unverified User 23 hours 59 minutes old must survive"
    );
    assert!(
        user_exists(&pool, verified_id).await,
        "verified User must never be deleted"
    );
}

#[sqlx::test]
async fn cleanup_cascades_roles_notes_throttle_and_tokens(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (old_id, _) = register(&app, "cascade-old@example.com", 2).await;

    sqlx::query("insert into notes (owner_id, title, body) values ($1, 'Old note', 'Old body')")
        .bind(old_id)
        .execute(&pool)
        .await
        .expect("seed note");
    sqlx::query(
        "insert into login_throttle (user_id, failed_attempts, locked_until) values ($1, 3, now() + interval '10 minutes')",
    )
    .bind(old_id)
    .execute(&pool)
    .await
    .expect("seed throttle");
    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now(), now() + interval '30 minutes')",
    )
    .bind(old_id)
    .bind("a".repeat(64))
    .execute(&pool)
    .await
    .expect("seed reset token");
    sqlx::query(
        "insert into email_verification_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now(), now() + interval '24 hours')",
    )
    .bind(old_id)
    .bind("b".repeat(64))
    .execute(&pool)
    .await
    .expect("seed verification token");

    for (table, query) in DEPENDENTS {
        assert_eq!(count(&pool, query, old_id).await, 1, "seed for {table}");
    }

    backdate_user_created_at(&pool, old_id, "25 hours").await;
    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;

    assert!(!user_exists(&pool, old_id).await);
    for (table, query) in DEPENDENTS {
        assert_eq!(
            count(&pool, query, old_id).await,
            0,
            "cascade must remove {table} rows"
        );
    }
}

#[sqlx::test]
async fn deleted_user_session_is_signed_out_on_next_request(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (old_id, cookie) = register(&app, "session-deleted@example.com", 2).await;
    let active = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(active.status, StatusCode::OK);

    backdate_user_created_at(&pool, old_id, "25 hours").await;
    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;
    assert!(!user_exists(&pool, old_id).await);

    let signed_out = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(signed_out.status, StatusCode::UNAUTHORIZED);
    assert_eq!(signed_out.json()["error"]["code"], "unauthorized");
}

#[sqlx::test]
async fn deleted_unverified_email_can_register_again_with_fresh_lifecycle(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = common::setup_with_email_verification(
        pool.clone(),
        EmailVerificationConfig::default(),
        Some(Arc::new(mailer.clone()) as Arc<dyn MailSender>),
    )
    .await;
    let (first_id, _) = register(&app, "reuse@example.com", 2).await;
    mailer.wait_for_messages(1).await;

    backdate_user_created_at(&pool, first_id, "25 hours").await;
    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;
    assert!(!user_exists(&pool, first_id).await);
    assert_eq!(count(&pool, VERIFICATION_TOKENS, first_id).await, 0);

    let response = common::send(
        &app,
        common::register_request_from(common::ip(3), "reuse@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    let body = response.json();
    assert_eq!(body["email"], "reuse@example.com");
    assert_eq!(body["email_verified"], false);
    let second_id = Uuid::parse_str(body["id"].as_str().expect("user id")).expect("valid UUID");
    assert_ne!(second_id, first_id);
    let verified_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(second_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_none());
    assert_eq!(
        common::database::user_roles(&pool, second_id).await,
        vec!["member".to_owned()]
    );
    mailer.wait_for_messages(2).await;
    assert_eq!(count(&pool, VERIFICATION_TOKENS, second_id).await, 1);

    let cookie = response.session_cookie_pair();
    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email_verified"], false);
}
