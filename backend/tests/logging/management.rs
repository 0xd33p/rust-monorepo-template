use sqlx::PgPool;
use uuid::Uuid;

use crate::common::{self, logging::LogBuffer};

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
    let cookie =
        common::admin_login_cookie_with_password(&app, "role-logs@example.com", password).await;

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
            common::management_api::role_payload("Log role", &["monitoring:read"]),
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
            common::management_api::role_payload("Log role", &["roles:manage"]),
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
