mod common;

use axum::{body::Body, http::Request};
use http_body_util::BodyExt;
use notes_backend::{app::router, state::AppState};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tower::ServiceExt;
use uuid::Uuid;

use common::logging::LogBuffer;

fn state(pool: PgPool) -> AppState {
    common::state(pool)
}

#[tokio::test]
async fn request_logs_omit_query_and_sensitive_headers() {
    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://starter:starter@127.0.0.1:5432/starter".to_owned());
    let pool = PgPoolOptions::new()
        .connect_lazy(&database_url)
        .expect("valid database URL");
    pool.close().await;

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = router(state(pool))
        .oneshot(
            Request::builder()
                .uri("/api/health?token=supersecretquery")
                .header("cookie", "session=supersecretcookie")
                .header("authorization", "Bearer supersecrettoken")
                .body(Body::empty())
                .expect("valid request"),
        )
        .await
        .expect("app should respond");

    assert_eq!(response.status().as_u16(), 200);
    let _ = response
        .into_body()
        .collect()
        .await
        .expect("body should collect");

    let logs = buffer.contents();
    assert!(logs.contains("method=GET"), "logs were: {logs}");
    assert!(logs.contains("path=/api/health"), "logs were: {logs}");
    assert!(!logs.contains("supersecret"), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
    assert!(!logs.contains("authorization"), "logs were: {logs}");
}

#[sqlx::test]
async fn registration_logs_omit_password_and_session_cookie(pool: PgPool) {
    let app = common::setup(pool).await;
    let password = "UniquePass 123!";
    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = common::send(&app, common::register_request("logs@example.com", password)).await;

    assert_eq!(response.status.as_u16(), 201);
    let cookie_pair = response.session_cookie_pair();
    let session_id = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(!response.text().contains(password));

    let logs = buffer.contents();
    assert!(
        logs.contains("path=/api/auth/register"),
        "logs were: {logs}"
    );
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(!logs.contains(session_id), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
}

#[sqlx::test]
async fn setup_logs_omit_token_password_and_session_cookie(pool: PgPool) {
    let app = common::setup_with_setup_token(pool, Some(common::setup_api::SETUP_TOKEN)).await;
    let wrong_token = "wrong-setup-token-secret-1234";
    let password = "UniquePass 123!";

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let rejected = common::send(
        &app,
        common::setup_api::admin_request(wrong_token, "logs@example.com", password),
    )
    .await;
    assert_eq!(rejected.status.as_u16(), 403);

    let response = common::send(
        &app,
        common::setup_api::admin_request(
            common::setup_api::SETUP_TOKEN,
            "logs@example.com",
            password,
        ),
    )
    .await;

    assert_eq!(response.status.as_u16(), 201);
    let cookie_pair = response.session_cookie_pair();
    let session_id = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(!response.text().contains(password));

    let logs = buffer.contents();
    assert!(logs.contains("path=/api/setup/admin"), "logs were: {logs}");
    assert!(logs.contains("setup completed"), "logs were: {logs}");
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(
        !logs.contains(common::setup_api::SETUP_TOKEN),
        "logs were: {logs}"
    );
    assert!(!logs.contains(wrong_token), "logs were: {logs}");
    assert!(!logs.contains(session_id), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
}

#[sqlx::test]
async fn sign_in_logs_omit_password_and_session_cookie(pool: PgPool) {
    let app = common::setup(pool).await;
    let email = "login-logs@example.com";
    let password = "UniquePass 123!";
    let registered = common::send(&app, common::register_request(email, password)).await;
    assert_eq!(registered.status.as_u16(), 201);
    let registered_cookie = registered.session_cookie_pair();
    let _logout = common::send(&app, common::logout_request(Some(&registered_cookie))).await;

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let response = common::send(&app, common::login_request(email, password)).await;

    assert_eq!(response.status.as_u16(), 200);
    let cookie_pair = response.session_cookie_pair();
    let session_id = cookie_pair
        .strip_prefix("session=")
        .expect("session cookie value");
    assert!(!response.text().contains(password));

    let logs = buffer.contents();
    assert!(logs.contains("path=/api/auth/login"), "logs were: {logs}");
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(!logs.contains(session_id), "logs were: {logs}");
    assert!(!logs.contains("cookie"), "logs were: {logs}");
}

#[sqlx::test]
async fn role_management_logs_record_role_and_permission_changes_without_secrets(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let password = "UniquePass 123!";
    let registered = common::send(
        &app,
        common::register_request("role-logs@example.com", password),
    )
    .await;
    assert_eq!(registered.status.as_u16(), 201);
    let user_id =
        Uuid::parse_str(registered.json()["id"].as_str().expect("user id")).expect("user UUID");
    let cookie = registered.session_cookie_pair();
    let admin_role: Uuid = sqlx::query_scalar("select id from roles where key = 'admin'")
        .fetch_one(&pool)
        .await
        .expect("admin role");
    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(user_id)
        .bind(admin_role)
        .execute(&pool)
        .await
        .expect("assign admin");

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let created = common::send(
        &app,
        common::management_api::create_role_request(
            Some(&cookie),
            common::management_api::role_payload("Log role", &["notes:read"]),
        ),
    )
    .await;
    assert_eq!(created.status.as_u16(), 201);
    let role_id = created.json()["id"].as_str().expect("role id").to_owned();

    let updated = common::send(
        &app,
        common::management_api::update_role_request(
            Some(&cookie),
            &role_id,
            common::management_api::role_payload("Log role", &["notes:create"]),
        ),
    )
    .await;
    assert_eq!(updated.status.as_u16(), 200);

    let deleted = common::send(
        &app,
        common::management_api::delete_role_request(Some(&cookie), &role_id),
    )
    .await;
    assert_eq!(deleted.status.as_u16(), 204);

    let logs = buffer.contents();
    for expected in [
        "role created",
        "role updated",
        "role permission granted",
        "role permission revoked",
        "role deleted",
    ] {
        assert!(
            logs.contains(expected),
            "missing {expected:?} in logs: {logs}"
        );
    }
    assert_eq!(
        logs.matches("role permission granted").count(),
        2,
        "logs were: {logs}"
    );
    assert_eq!(
        logs.matches("role permission revoked").count(),
        2,
        "logs were: {logs}"
    );
    assert!(!logs.contains(password), "logs were: {logs}");
    assert!(!logs.contains(&cookie), "logs were: {logs}");
}

#[sqlx::test]
async fn user_role_assignment_logs_record_grants_and_revocations_without_secrets(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = common::register_request("assign-logs-admin@example.com", "UniquePass 123!");
    let admin_response = common::send(&app, admin).await;
    assert_eq!(admin_response.status.as_u16(), 201);
    let admin_id = Uuid::parse_str(admin_response.json()["id"].as_str().expect("admin id"))
        .expect("admin UUID");
    let admin_cookie = admin_response.session_cookie_pair();
    let admin_role: Uuid = sqlx::query_scalar("select id from roles where key = 'admin'")
        .fetch_one(&pool)
        .await
        .expect("admin role");
    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(admin_id)
        .bind(admin_role)
        .execute(&pool)
        .await
        .expect("assign admin");

    let target_password = "UniquePass 456!";
    let target_response = common::send(
        &app,
        common::register_request("assign-logs-target@example.com", target_password),
    )
    .await;
    assert_eq!(target_response.status.as_u16(), 201);
    let target_id = Uuid::parse_str(target_response.json()["id"].as_str().expect("target id"))
        .expect("target UUID");
    let target_cookie = target_response.session_cookie_pair();
    let member_role: Uuid = sqlx::query_scalar("select id from roles where key = 'member'")
        .fetch_one(&pool)
        .await
        .expect("member role");

    let buffer = LogBuffer::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(buffer.clone())
        .with_ansi(false)
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let assigned = common::send(
        &app,
        common::management_api::replace_user_roles_request(
            Some(&admin_cookie),
            &target_id.to_string(),
            &[admin_role.to_string().as_str()],
        ),
    )
    .await;
    assert_eq!(assigned.status.as_u16(), 200);

    let revoked = common::send(
        &app,
        common::management_api::replace_user_roles_request(
            Some(&admin_cookie),
            &target_id.to_string(),
            &[member_role.to_string().as_str()],
        ),
    )
    .await;
    assert_eq!(revoked.status.as_u16(), 200);

    let logs = buffer.contents();
    for expected in [
        "user roles replaced",
        "user role granted",
        "user role revoked",
    ] {
        assert!(
            logs.contains(expected),
            "missing {expected:?} in logs: {logs}"
        );
    }
    assert!(!logs.contains("UniquePass"), "logs were: {logs}");
    assert!(!logs.contains(&admin_cookie), "logs were: {logs}");
    assert!(!logs.contains(&target_cookie), "logs were: {logs}");
    assert!(
        !logs.contains("assign-logs-target@example.com"),
        "logs were: {logs}"
    );
}
