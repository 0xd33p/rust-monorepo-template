use axum::http::StatusCode;
use sqlx::PgPool;

use super::{assert_error, create_role, register, register_admin, replace_roles};
use crate::common;

#[sqlx::test]
async fn overview_enforces_authentication_and_monitoring_read_before_query_checks(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let anonymous = common::send(
        &app,
        common::monitoring::overview_request_with_query(None, Some("window=invalid")),
    )
    .await;
    assert_error(&anonymous, StatusCode::UNAUTHORIZED, "unauthorized");

    let member = register(&app, "overview-member@example.com").await;
    let member_response = common::send(
        &app,
        common::monitoring::overview_request_with_query(
            Some(&member.cookie),
            Some("window=invalid"),
        ),
    )
    .await;
    assert_error(&member_response, StatusCode::FORBIDDEN, "forbidden");

    let manager_role = create_role(&pool, "Role manager only", &["roles:manage"]).await;
    replace_roles(&pool, member.id, &[manager_role]).await;
    let manager_response = common::send(
        &app,
        common::monitoring::overview_request_with_query(
            Some(&member.cookie),
            Some("window=invalid"),
        ),
    )
    .await;
    assert_error(&manager_response, StatusCode::FORBIDDEN, "forbidden");

    let monitor_role = create_role(&pool, "Monitor only", &["monitoring:read"]).await;
    replace_roles(&pool, member.id, &[monitor_role]).await;
    let monitor_cookie = common::admin_login_cookie(&app, "overview-member@example.com").await;
    let monitor_response = common::send(
        &app,
        common::monitoring::overview_request(Some(&monitor_cookie)),
    )
    .await;
    assert_eq!(monitor_response.status, StatusCode::OK);

    let admin = register_admin(&app, &pool, "overview-admin@example.com").await;
    let admin_response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(admin_response.status, StatusCode::OK);

    let another_member = register(&app, "overview-plain-member@example.com").await;
    let plain_member_response = common::send(
        &app,
        common::monitoring::overview_request(Some(&another_member.cookie)),
    )
    .await;
    assert_error(&plain_member_response, StatusCode::FORBIDDEN, "forbidden");
}
