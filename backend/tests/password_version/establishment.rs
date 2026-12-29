use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    common,
    support::{assert_session_cleared, assert_unauthorized, assert_version_hidden},
};

#[sqlx::test]
async fn registration_and_sign_in_store_the_current_password_version(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "version-sign-in@example.com";

    let registered = common::send(
        &app,
        common::register_request(email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    assert_version_hidden(&registered, "register");
    let user_id =
        Uuid::parse_str(registered.json()["id"].as_str().expect("user id")).expect("valid UUID");
    let register_cookie = registered.session_cookie_pair();

    let first_me = common::send(&app, common::me_request(Some(&register_cookie))).await;
    assert_eq!(first_me.status, StatusCode::OK);
    assert_version_hidden(&first_me, "me");
    let register_version: i32 =
        sqlx::query_scalar("select password_version from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("registered password version");
    assert_eq!(register_version, 1);

    sqlx::query("update users set password_version = 2 where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("advance password version");

    let stale_register = common::send(&app, common::me_request(Some(&register_cookie))).await;
    assert_unauthorized(&stale_register, "registration session after version change");
    assert_session_cleared(&stale_register, "registration session after version change");
    let repeated = common::send(&app, common::me_request(Some(&register_cookie))).await;
    assert_unauthorized(&repeated, "repeated stale registration session");

    let login = common::send(&app, common::login_request(email, common::VALID_PASSWORD)).await;
    assert_eq!(login.status, StatusCode::OK);
    assert_version_hidden(&login, "login");
    let login_cookie = login.session_cookie_pair();

    let signed_in = common::send(&app, common::me_request(Some(&login_cookie))).await;
    assert_eq!(signed_in.status, StatusCode::OK);
    assert_version_hidden(&signed_in, "signed-in me");

    sqlx::query("update users set password_version = 3 where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("advance password version again");

    let stale_login = common::send(&app, common::me_request(Some(&login_cookie))).await;
    assert_unauthorized(&stale_login, "sign-in session after version change");
    assert_session_cleared(&stale_login, "sign-in session after version change");
    let repeated_login = common::send(&app, common::me_request(Some(&login_cookie))).await;
    assert_unauthorized(&repeated_login, "repeated stale sign-in session");
}

#[sqlx::test]
async fn setup_and_admin_sign_in_store_the_current_password_version(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "version-admin@example.com";

    let setup = common::send(
        &app,
        common::setup_api::admin_request(email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    assert_version_hidden(&setup, "setup");
    let setup_cookie = setup.session_cookie_pair();
    let user_id =
        Uuid::parse_str(setup.json()["id"].as_str().expect("user id")).expect("valid UUID");

    let setup_me = common::send(&app, common::me_request(Some(&setup_cookie))).await;
    assert_eq!(setup_me.status, StatusCode::OK);

    sqlx::query("update users set password_version = 2 where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("advance password version");

    let stale_setup = common::send(&app, common::me_request(Some(&setup_cookie))).await;
    assert_unauthorized(&stale_setup, "setup session after version change");
    assert_session_cleared(&stale_setup, "setup session after version change");

    let admin_login = common::send(
        &app,
        common::admin_login_request(email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(admin_login.status, StatusCode::OK);
    assert_version_hidden(&admin_login, "admin login");
    let admin_cookie = admin_login.session_cookie_pair();

    let admin_session =
        common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_eq!(admin_session.status, StatusCode::OK);
    assert_version_hidden(&admin_session, "admin session");
    let roles = common::send(
        &app,
        common::management_api::roles_request(Some(&admin_cookie)),
    )
    .await;
    assert_eq!(roles.status, StatusCode::OK);

    sqlx::query("update users set password_version = 3 where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("advance password version again");

    let stale_admin_session =
        common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_unauthorized(&stale_admin_session, "admin session after version change");
    assert_session_cleared(&stale_admin_session, "admin session after version change");
    let stale_admin_endpoint = common::send(
        &app,
        common::management_api::roles_request(Some(&admin_cookie)),
    )
    .await;
    assert_unauthorized(&stale_admin_endpoint, "admin endpoint after version change");
    let stale_me = common::send(&app, common::me_request(Some(&admin_cookie))).await;
    assert_unauthorized(&stale_me, "me after admin version change");
}
