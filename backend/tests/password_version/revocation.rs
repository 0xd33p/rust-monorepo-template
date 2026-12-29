use axum::http::StatusCode;
use common::mail::CaptureMailer;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        NEW_PASSWORD, OLD_PASSWORD, assert_session_cleared, assert_unauthorized, reset_password,
        setup_with_mail,
    },
};

#[sqlx::test]
async fn password_reset_invalidates_existing_sessions_and_new_password_signs_in(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-revoke-member@example.com";

    let registered = common::send(&app, common::register_request(email, OLD_PASSWORD)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let first_cookie = registered.session_cookie_pair();
    let user_id: uuid::Uuid = registered.json()["id"]
        .as_str()
        .expect("user id")
        .parse()
        .expect("valid UUID");

    let login = common::send(&app, common::login_request(email, OLD_PASSWORD)).await;
    assert_eq!(login.status, StatusCode::OK);
    let second_cookie = login.session_cookie_pair();
    assert_ne!(first_cookie, second_cookie);

    for (label, cookie) in [("first", &first_cookie), ("second", &second_cookie)] {
        let me = common::send(&app, common::me_request(Some(cookie))).await;
        assert_eq!(me.status, StatusCode::OK, "{label} session before reset");
    }

    reset_password(&app, &mailer, email, NEW_PASSWORD).await;

    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("password version after reset");
    assert_eq!(version, 2);

    let stale_admin = common::send(
        &app,
        common::management_api::roles_request(Some(&first_cookie)),
    )
    .await;
    assert_unauthorized(&stale_admin, "stale first session on admin endpoint");
    assert_session_cleared(&stale_admin, "stale first session on admin endpoint");
    let stale_me = common::send(&app, common::me_request(Some(&first_cookie))).await;
    assert_unauthorized(&stale_me, "stale first session on me");
    let stale_logout = common::send(&app, common::logout_request(Some(&first_cookie))).await;
    assert_unauthorized(&stale_logout, "stale first session on logout");

    let stale_second = common::send(&app, common::me_request(Some(&second_cookie))).await;
    assert_unauthorized(&stale_second, "stale second session on me");
    assert_session_cleared(&stale_second, "stale second session on me");
    let repeated_second = common::send(&app, common::me_request(Some(&second_cookie))).await;
    assert_unauthorized(&repeated_second, "repeated stale second session");

    let old_login = common::send(&app, common::login_request(email, OLD_PASSWORD)).await;
    assert_eq!(old_login.status, StatusCode::UNAUTHORIZED);
    assert_eq!(old_login.json()["error"]["code"], "invalid_credentials");

    let new_login = common::send(&app, common::login_request(email, NEW_PASSWORD)).await;
    assert_eq!(new_login.status, StatusCode::OK);
    let new_cookie = new_login.session_cookie_pair();
    let new_me = common::send(&app, common::me_request(Some(&new_cookie))).await;
    assert_eq!(new_me.status, StatusCode::OK);
    assert_eq!(new_me.json()["email"], email);

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 1);
}

#[sqlx::test]
async fn password_reset_invalidates_admin_scoped_sessions_and_loses_admin_scope(pool: PgPool) {
    let mailer = CaptureMailer::default();
    let app = setup_with_mail(pool.clone(), &mailer).await;
    let email = "reset-revoke-admin@example.com";

    let setup = common::send(&app, common::setup_api::admin_request(email, OLD_PASSWORD)).await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let setup_cookie = setup.session_cookie_pair();

    let login = common::send(&app, common::login_request(email, OLD_PASSWORD)).await;
    assert_eq!(login.status, StatusCode::OK);
    let notes_cookie = login.session_cookie_pair();

    let admin_login = common::send(&app, common::admin_login_request(email, OLD_PASSWORD)).await;
    assert_eq!(admin_login.status, StatusCode::OK);
    let admin_cookie = admin_login.session_cookie_pair();

    let admin_session =
        common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_eq!(admin_session.status, StatusCode::OK);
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

    reset_password(&app, &mailer, email, NEW_PASSWORD).await;

    let stale_admin_session =
        common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_unauthorized(&stale_admin_session, "stale admin session");
    assert_session_cleared(&stale_admin_session, "stale admin session");
    for (label, request) in [
        (
            "roles after reset",
            common::management_api::roles_request(Some(&admin_cookie)),
        ),
        (
            "monitoring after reset",
            common::monitoring::overview_request(Some(&admin_cookie)),
        ),
        (
            "setup session after reset",
            common::me_request(Some(&setup_cookie)),
        ),
        (
            "notes session after reset",
            common::me_request(Some(&notes_cookie)),
        ),
    ] {
        let response = common::send(&app, request).await;
        assert_unauthorized(&response, label);
    }

    let post_reset_admin_login =
        common::send(&app, common::admin_login_request(email, NEW_PASSWORD)).await;
    assert_eq!(post_reset_admin_login.status, StatusCode::OK);
    let post_reset_cookie = post_reset_admin_login.session_cookie_pair();
    let post_reset_session = common::send(
        &app,
        common::admin_session_request(Some(&post_reset_cookie)),
    )
    .await;
    assert_eq!(post_reset_session.status, StatusCode::OK);
    let post_reset_roles = common::send(
        &app,
        common::management_api::roles_request(Some(&post_reset_cookie)),
    )
    .await;
    assert_eq!(post_reset_roles.status, StatusCode::OK);
}
