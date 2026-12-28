mod common;

use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

const ADMIN_PERMISSIONS: [&str; 6] = [
    "monitoring:read",
    "notes:create",
    "notes:delete",
    "notes:read",
    "notes:update",
    "roles:manage",
];

#[sqlx::test]
async fn admin_area_requires_a_fresh_login_even_for_the_onboarded_admin(pool: PgPool) {
    let app = common::setup(pool).await;
    let email = "portal-admin@example.com";
    let setup = common::send(
        &app,
        common::setup_api::admin_request(email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let notes_cookie = setup.session_cookie_pair();

    let me = common::send(&app, common::me_request(Some(&notes_cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["permissions"], json!(ADMIN_PERMISSIONS));

    let roles = common::send(
        &app,
        common::management_api::roles_request(Some(&notes_cookie)),
    )
    .await;
    assert_eq!(roles.status, StatusCode::UNAUTHORIZED);
    assert_eq!(roles.json()["error"]["code"], "unauthorized");

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&notes_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::UNAUTHORIZED);
    assert_eq!(overview.json()["error"]["code"], "unauthorized");

    let session = common::send(&app, common::admin_session_request(Some(&notes_cookie))).await;
    assert_eq!(session.status, StatusCode::UNAUTHORIZED);
    assert_eq!(session.json()["error"]["code"], "unauthorized");

    let wrong = common::send(
        &app,
        common::admin_login_request_with_cookie(
            email,
            "wrong password 123456",
            Some(&notes_cookie),
        ),
    )
    .await;
    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    assert_eq!(wrong.json()["error"]["code"], "invalid_credentials");
    let still_signed_in = common::send(&app, common::me_request(Some(&notes_cookie))).await;
    assert_eq!(still_signed_in.status, StatusCode::OK);

    let login = common::send(
        &app,
        common::admin_login_request_with_cookie(email, common::VALID_PASSWORD, Some(&notes_cookie)),
    )
    .await;
    assert_eq!(login.status, StatusCode::OK);
    assert_eq!(login.json()["email"], email);
    assert_eq!(login.json()["permissions"], json!(ADMIN_PERMISSIONS));
    let admin_cookie = login.session_cookie_pair();
    assert_ne!(admin_cookie, notes_cookie);
    assert!(!login.text().contains(common::VALID_PASSWORD));

    let replaced = common::send(&app, common::me_request(Some(&notes_cookie))).await;
    assert_eq!(replaced.status, StatusCode::UNAUTHORIZED);

    let session = common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_eq!(session.status, StatusCode::OK);
    assert_eq!(session.json()["permissions"], json!(ADMIN_PERMISSIONS));

    let roles = common::send(
        &app,
        common::management_api::roles_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(roles.status, StatusCode::OK);

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);
}

#[sqlx::test]
async fn admin_login_rejects_members_without_replacing_their_notes_session(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let member = common::send(
        &app,
        common::register_request("portal-member@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(member.status, StatusCode::CREATED);
    let notes_cookie = member.session_cookie_pair();

    let rejected = common::send(
        &app,
        common::admin_login_request_with_cookie(
            "portal-member@example.com",
            common::VALID_PASSWORD,
            Some(&notes_cookie),
        ),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::FORBIDDEN);
    assert_eq!(rejected.json()["error"]["code"], "forbidden");

    let me = common::send(&app, common::me_request(Some(&notes_cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(
        me.json()["permissions"],
        json!(["notes:create", "notes:delete", "notes:read", "notes:update"])
    );

    let session = common::send(&app, common::admin_session_request(Some(&notes_cookie))).await;
    assert_eq!(session.status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test]
async fn monitoring_only_users_can_start_and_clear_an_admin_session(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let member = common::send(
        &app,
        common::register_request("portal-monitor@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(member.status, StatusCode::CREATED);
    let member_id = member.json()["id"].as_str().expect("member id").to_owned();
    let notes_cookie = member.session_cookie_pair();

    let role_id: uuid::Uuid =
        sqlx::query_scalar("insert into roles (name) values ('Portal monitor') returning id")
            .fetch_one(&pool)
            .await
            .expect("create role");
    sqlx::query(
        "insert into role_permissions (role_id, permission_code) values ($1, 'monitoring:read')",
    )
    .bind(role_id)
    .execute(&pool)
    .await
    .expect("grant monitoring permission");
    sqlx::query("delete from user_roles where user_id = $1")
        .bind(uuid::Uuid::parse_str(&member_id).expect("member UUID"))
        .execute(&pool)
        .await
        .expect("clear member roles");
    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(uuid::Uuid::parse_str(&member_id).expect("member UUID"))
        .bind(role_id)
        .execute(&pool)
        .await
        .expect("assign monitor role");

    let login = common::send(
        &app,
        common::admin_login_request_with_cookie(
            "portal-monitor@example.com",
            common::VALID_PASSWORD,
            Some(&notes_cookie),
        ),
    )
    .await;
    assert_eq!(login.status, StatusCode::OK);
    assert_eq!(login.json()["permissions"], json!(["monitoring:read"]));
    let admin_cookie = login.session_cookie_pair();

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::OK);

    let roles = common::send(
        &app,
        common::management_api::roles_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(roles.status, StatusCode::FORBIDDEN);
    assert_eq!(roles.json()["error"]["code"], "forbidden");

    let cleared = common::send(&app, common::admin_logout_request(Some(&admin_cookie))).await;
    assert_eq!(cleared.status, StatusCode::NO_CONTENT);

    let session = common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_eq!(session.status, StatusCode::UNAUTHORIZED);

    let overview = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(overview.status, StatusCode::UNAUTHORIZED);

    let me = common::send(&app, common::me_request(Some(&admin_cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
}

#[sqlx::test]
async fn admin_session_endpoints_require_authentication_and_admin_scope(pool: PgPool) {
    let app = common::setup(pool.clone()).await;

    let anonymous_session = common::send(&app, common::admin_session_request(None)).await;
    assert_eq!(anonymous_session.status, StatusCode::UNAUTHORIZED);
    let anonymous_login = common::send(
        &app,
        common::admin_login_request("admin@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(anonymous_login.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        anonymous_login.json()["error"]["code"],
        "invalid_credentials"
    );
    let anonymous_logout = common::send(&app, common::admin_logout_request(None)).await;
    assert_eq!(anonymous_logout.status, StatusCode::UNAUTHORIZED);

    let member = common::send(
        &app,
        common::register_request("session-member@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(member.status, StatusCode::CREATED);
    let cookie = member.session_cookie_pair();
    let logout = common::send(&app, common::admin_logout_request(Some(&cookie))).await;
    assert_eq!(logout.status, StatusCode::UNAUTHORIZED);
}
