use app_backend::{background::run_cleanup_cycle, features::monitoring::Monitoring};
use sqlx::PgPool;

use crate::{
    common,
    support::{RESET_TOKENS, backdate_user_created_at, count, register, user_exists},
};

#[sqlx::test]
async fn cleanup_cycle_removes_expired_sessions_reset_tokens_and_unverified_users(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let (old_id, _) = register(&app, "cycle-old-user@example.com", 2).await;
    let (token_id, _) = register(&app, "cycle-token@example.com", 3).await;

    sqlx::query("update tower_sessions.session set expiry_date = now() - interval '1 hour'")
        .execute(&pool)
        .await
        .expect("expire sessions");
    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now() - interval '2 hours', now() - interval '1 hour')",
    )
    .bind(token_id)
    .bind("c".repeat(64))
    .execute(&pool)
    .await
    .expect("seed expired reset token");
    backdate_user_created_at(&pool, old_id, "25 hours").await;

    let monitoring = Monitoring::with_pool(pool.clone());
    run_cleanup_cycle(&pool, &monitoring).await;

    assert!(!user_exists(&pool, old_id).await);
    assert!(user_exists(&pool, token_id).await);
    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 0, "expired sessions must be removed");
    assert_eq!(
        count(&pool, RESET_TOKENS, token_id).await,
        0,
        "expired reset tokens must be removed"
    );
}
