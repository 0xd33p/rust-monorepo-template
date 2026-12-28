use sqlx::PgPool;
use uuid::Uuid;

use crate::common::{self, logging::LogBuffer};

#[sqlx::test]
async fn user_role_assignment_logs_record_grants_and_revocations_without_secrets(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = common::register_request("assign-logs-admin@example.com", "UniquePass 123!");
    let admin_response = common::send(&app, admin).await;
    assert_eq!(admin_response.status.as_u16(), 201);
    let admin_id = Uuid::parse_str(admin_response.json()["id"].as_str().expect("admin id"))
        .expect("admin UUID");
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
    let admin_cookie = common::admin_login_cookie_with_password(
        &app,
        "assign-logs-admin@example.com",
        "UniquePass 123!",
    )
    .await;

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
