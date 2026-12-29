mod common;

use std::sync::Arc;

use app_backend::{
    background::run_cleanup_cycle, config::EmailVerificationConfig,
    features::monitoring::Monitoring, mail::MailSender,
};
use axum::{Router, http::StatusCode};
use chrono::{DateTime, Utc};
use common::mail::CaptureMailer;
use sqlx::PgPool;
use uuid::Uuid;

async fn register(app: &Router, email: &str, ip_octet: u8) -> (Uuid, String) {
    let response = common::send(
        app,
        common::register_request_from(common::ip(ip_octet), email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    let id = Uuid::parse_str(response.json()["id"].as_str().expect("user id")).expect("valid UUID");
    (id, response.session_cookie_pair())
}

async fn backdate_user_created_at(pool: &PgPool, user_id: Uuid, interval: &str) {
    sqlx::query("update users set created_at = now() - $2::interval where id = $1")
        .bind(user_id)
        .bind(interval)
        .execute(pool)
        .await
        .expect("backdate user created_at");
}

async fn user_exists(pool: &PgPool, user_id: Uuid) -> bool {
    sqlx::query_scalar("select exists (select 1 from users where id = $1)")
        .bind(user_id)
        .fetch_one(pool)
        .await
        .expect("user existence")
}

async fn count_for(pool: &PgPool, table: &str, column: &str, user_id: Uuid) -> i64 {
    let query = match (table, column) {
        ("user_roles", "user_id") => "select count(*) from user_roles where user_id = $1",
        ("notes", "owner_id") => "select count(*) from notes where owner_id = $1",
        ("login_throttle", "user_id") => "select count(*) from login_throttle where user_id = $1",
        ("password_reset_tokens", "user_id") => {
            "select count(*) from password_reset_tokens where user_id = $1"
        }
        ("email_verification_tokens", "user_id") => {
            "select count(*) from email_verification_tokens where user_id = $1"
        }
        _ => panic!("unsupported row count for {table}.{column}"),
    };
    sqlx::query_scalar(query)
        .bind(user_id)
        .fetch_one(pool)
        .await
        .expect("row count")
}

#[sqlx::test]
async fn cleanup_deletes_only_unverified_users_older_than_24_hours(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (old_id, _) = register(&app, "old-unverified@example.com", 2).await;
    let (young_id, _) = register(&app, "young-unverified@example.com", 3).await;
    let (verified_id, _) = register(&app, "old-verified@example.com", 4).await;

    sqlx::query(
        "update users set email_verified_at = now(), created_at = now() - interval '72 hours' where id = $1",
    )
    .bind(verified_id)
    .execute(&pool)
    .await
    .expect("verify old user");
    backdate_user_created_at(&pool, old_id, "25 hours").await;

    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;

    assert!(
        !user_exists(&pool, old_id).await,
        "old unverified User must be deleted"
    );
    assert!(
        user_exists(&pool, young_id).await,
        "unverified User younger than 24 hours must survive"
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

    let seeded = [
        ("user_roles", "user_id"),
        ("notes", "owner_id"),
        ("login_throttle", "user_id"),
        ("password_reset_tokens", "user_id"),
        ("email_verification_tokens", "user_id"),
    ];
    for (table, column) in seeded {
        assert_eq!(
            count_for(&pool, table, column, old_id).await,
            1,
            "seed for {table}"
        );
    }

    backdate_user_created_at(&pool, old_id, "25 hours").await;
    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;

    assert!(!user_exists(&pool, old_id).await);
    for (table, column) in seeded {
        assert_eq!(
            count_for(&pool, table, column, old_id).await,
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
    assert_eq!(
        count_for(&pool, "email_verification_tokens", "user_id", first_id).await,
        0
    );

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
    assert_eq!(
        count_for(&pool, "email_verification_tokens", "user_id", second_id).await,
        1
    );

    let cookie = response.session_cookie_pair();
    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email_verified"], false);
}

#[sqlx::test]
async fn cleanup_cycle_removes_expired_sessions_reset_tokens_and_unverified_users(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (old_id, _) = register(&app, "cycle-old-user@example.com", 2).await;
    let (expired_token_id, _) = register(&app, "cycle-expired-token@example.com", 3).await;
    let (active_token_id, _) = register(&app, "cycle-active-token@example.com", 4).await;

    sqlx::query("update tower_sessions.session set expiry_date = now() - interval '1 hour'")
        .execute(&pool)
        .await
        .expect("expire sessions");
    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now() - interval '2 hours', now() - interval '1 hour')",
    )
    .bind(expired_token_id)
    .bind("c".repeat(64))
    .execute(&pool)
    .await
    .expect("seed expired reset token");
    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now(), now() + interval '1 hour')",
    )
    .bind(active_token_id)
    .bind("d".repeat(64))
    .execute(&pool)
    .await
    .expect("seed active reset token");
    backdate_user_created_at(&pool, old_id, "25 hours").await;

    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;

    assert!(!user_exists(&pool, old_id).await);
    assert!(user_exists(&pool, expired_token_id).await);
    assert!(user_exists(&pool, active_token_id).await);
    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 0, "expired sessions must be removed");
    assert_eq!(
        count_for(&pool, "password_reset_tokens", "user_id", expired_token_id).await,
        0,
        "expired reset tokens must be removed"
    );
    assert_eq!(
        count_for(&pool, "password_reset_tokens", "user_id", active_token_id).await,
        1,
        "active reset tokens must survive"
    );
}
