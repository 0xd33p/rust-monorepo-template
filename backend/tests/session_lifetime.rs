mod common;

use std::time::Duration;

use axum::{Router, http::StatusCode};
use notes_backend::{
    background::{BackgroundTasks, spawn_session_cleanup},
    features::monitoring::Monitoring,
};
use sqlx::PgPool;

async fn register_cookie(app: &Router, email: &str) -> String {
    let response = common::send(app, common::register_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(response.status, StatusCode::CREATED);
    response.session_cookie_pair()
}

#[sqlx::test]
async fn idle_session_expires_after_configured_inactivity(pool: PgPool) {
    let app = common::setup_with_lifetimes(
        pool,
        false,
        Duration::from_millis(500),
        Duration::from_secs(30),
    )
    .await;
    let cookie = register_cookie(&app, "idle@example.com").await;

    let active = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(active.status, StatusCode::OK);

    tokio::time::sleep(Duration::from_millis(700)).await;

    let expired = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(expired.status, StatusCode::UNAUTHORIZED);
    assert_eq!(expired.json()["error"]["code"], "unauthorized");
}

#[sqlx::test]
async fn activity_slides_the_idle_timeout(pool: PgPool) {
    let app = common::setup_with_lifetimes(
        pool,
        false,
        Duration::from_millis(900),
        Duration::from_secs(30),
    )
    .await;
    let cookie = register_cookie(&app, "sliding@example.com").await;

    tokio::time::sleep(Duration::from_millis(500)).await;
    let first = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(first.status, StatusCode::OK);

    tokio::time::sleep(Duration::from_millis(600)).await;
    let second = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(second.status, StatusCode::OK);

    tokio::time::sleep(Duration::from_millis(1100)).await;
    let expired = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(expired.status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test]
async fn active_session_expires_after_the_absolute_lifetime(pool: PgPool) {
    let app = common::setup_with_lifetimes(
        pool,
        false,
        Duration::from_secs(30),
        Duration::from_millis(1500),
    )
    .await;
    let cookie = register_cookie(&app, "absolute@example.com").await;

    tokio::time::sleep(Duration::from_millis(500)).await;
    let active = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(active.status, StatusCode::OK);

    tokio::time::sleep(Duration::from_millis(1300)).await;
    let expired = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(expired.status, StatusCode::UNAUTHORIZED);
    assert_eq!(expired.json()["error"]["code"], "unauthorized");
}

#[sqlx::test]
async fn background_cleanup_removes_expired_sessions_and_stops_cleanly(pool: PgPool) {
    let app = common::setup_with_lifetimes(
        pool.clone(),
        false,
        Duration::from_millis(150),
        Duration::from_secs(30),
    )
    .await;
    let _cookie = register_cookie(&app, "cleanup@example.com").await;

    let initial_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(initial_count, 1);

    tokio::time::sleep(Duration::from_millis(300)).await;

    let monitoring = Monitoring::with_pool(pool.clone());
    let mut tasks = BackgroundTasks::new();
    spawn_session_cleanup(
        &mut tasks,
        pool.clone(),
        monitoring,
        Duration::from_millis(25),
    );
    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
    loop {
        let count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
            .fetch_one(&pool)
            .await
            .expect("session count");
        if count == 0 {
            break;
        }
        assert!(
            tokio::time::Instant::now() < deadline,
            "expired session was not removed by the cleanup task"
        );
        tokio::time::sleep(Duration::from_millis(20)).await;
    }

    tokio::time::timeout(Duration::from_secs(1), tasks.abort_all())
        .await
        .expect("cleanup task should stop promptly");
}
