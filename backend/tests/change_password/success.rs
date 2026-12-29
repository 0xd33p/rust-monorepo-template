use axum::http::StatusCode;
use sqlx::PgPool;

use crate::{
    common,
    support::{
        CURRENT_PASSWORD, NEW_PASSWORD, assert_session_cleared, assert_unauthorized,
        insert_reset_token, register_cookie, user_id,
    },
};

fn hash_matches(password: &str, hash: &str) -> bool {
    argon2::password_hash::PasswordVerifier::verify_password(
        &argon2::Argon2::default(),
        password.as_bytes(),
        hash,
    )
    .is_ok()
}

#[sqlx::test]
async fn change_updates_hash_version_clears_tokens_and_swaps_sign_in_password(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "change-success@example.com";
    let cookie = register_cookie(&app, email, CURRENT_PASSWORD).await;
    let id = user_id(&pool, email).await;
    let old_hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("old hash");
    insert_reset_token(&pool, id).await;

    let response = common::send(
        &app,
        common::change_password_request(Some(&cookie), CURRENT_PASSWORD, NEW_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::NO_CONTENT);
    assert!(response.body.is_empty());

    let new_hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("new hash");
    assert_ne!(new_hash, old_hash);
    assert_ne!(new_hash, NEW_PASSWORD);
    assert!(new_hash.starts_with("$argon2id$"));
    assert!(hash_matches(NEW_PASSWORD, &new_hash));
    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(id)
        .fetch_one(&pool)
        .await
        .expect("password version");
    assert_eq!(version, 2);
    let token_count: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
            .bind(id)
            .fetch_one(&pool)
            .await
            .expect("reset token count");
    assert_eq!(token_count, 0);

    let old_login = common::send(
        &app,
        common::login_request_from(common::ip(11), email, CURRENT_PASSWORD),
    )
    .await;
    assert_eq!(old_login.status, StatusCode::UNAUTHORIZED);
    assert_eq!(old_login.json()["error"]["code"], "invalid_credentials");

    let new_login = common::send(
        &app,
        common::login_request_from(common::ip(12), email, NEW_PASSWORD),
    )
    .await;
    assert_eq!(new_login.status, StatusCode::OK);
    assert_eq!(new_login.json()["email"], email);
}

#[sqlx::test]
async fn change_keeps_current_session_and_invalidates_other_sessions(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "change-sessions@example.com";
    let first_cookie = register_cookie(&app, email, CURRENT_PASSWORD).await;
    let second_login = common::send(
        &app,
        common::login_request_from(common::ip(9), email, CURRENT_PASSWORD),
    )
    .await;
    assert_eq!(second_login.status, StatusCode::OK);
    let second_cookie = second_login.session_cookie_pair();

    let changed = common::send(
        &app,
        common::change_password_request(Some(&first_cookie), CURRENT_PASSWORD, NEW_PASSWORD),
    )
    .await;
    assert_eq!(changed.status, StatusCode::NO_CONTENT);

    let current_me = common::send(&app, common::me_request(Some(&first_cookie))).await;
    assert_eq!(current_me.status, StatusCode::OK);
    assert_eq!(current_me.json()["email"], email);

    let stale_me = common::send(&app, common::me_request(Some(&second_cookie))).await;
    assert_unauthorized(&stale_me, "other session after change");
    assert_session_cleared(&stale_me, "other session after change");
    let repeated = common::send(&app, common::me_request(Some(&second_cookie))).await;
    assert_unauthorized(&repeated, "repeated other session after change");
}

#[sqlx::test]
async fn change_preserves_current_admin_scope_and_revokes_other_admin_sessions(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "change-admin@example.com";
    let setup = common::send(
        &app,
        common::setup_api::admin_request(email, CURRENT_PASSWORD),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let setup_cookie = setup.session_cookie_pair();

    let notes_login = common::send(
        &app,
        common::login_request_from(common::ip(50), email, CURRENT_PASSWORD),
    )
    .await;
    assert_eq!(notes_login.status, StatusCode::OK);
    let notes_cookie = notes_login.session_cookie_pair();

    let admin_login =
        common::send(&app, common::admin_login_request(email, CURRENT_PASSWORD)).await;
    assert_eq!(admin_login.status, StatusCode::OK);
    let admin_cookie = admin_login.session_cookie_pair();

    let changed = common::send(
        &app,
        common::change_password_request_from(
            common::ip(51),
            Some(&admin_cookie),
            CURRENT_PASSWORD,
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(changed.status, StatusCode::NO_CONTENT);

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
    let current_me = common::send(&app, common::me_request(Some(&admin_cookie))).await;
    assert_eq!(current_me.status, StatusCode::OK);

    for (label, cookie) in [
        ("setup", setup_cookie.as_str()),
        ("notes", notes_cookie.as_str()),
    ] {
        let stale = common::send(&app, common::me_request(Some(cookie))).await;
        assert_unauthorized(&stale, &format!("{label} session after admin change"));
        assert_session_cleared(&stale, &format!("{label} session after admin change"));
    }

    let new_admin_login =
        common::send(&app, common::admin_login_request(email, NEW_PASSWORD)).await;
    assert_eq!(new_admin_login.status, StatusCode::OK);
    let new_admin_cookie = new_admin_login.session_cookie_pair();
    let new_admin_session =
        common::send(&app, common::admin_session_request(Some(&new_admin_cookie))).await;
    assert_eq!(new_admin_session.status, StatusCode::OK);
}

#[sqlx::test]
async fn change_invalidates_an_existing_admin_scoped_session_when_changed_elsewhere(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let email = "change-revoke-admin@example.com";
    let setup = common::send(
        &app,
        common::setup_api::admin_request(email, CURRENT_PASSWORD),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);
    let setup_cookie = setup.session_cookie_pair();
    let admin_login =
        common::send(&app, common::admin_login_request(email, CURRENT_PASSWORD)).await;
    assert_eq!(admin_login.status, StatusCode::OK);
    let admin_cookie = admin_login.session_cookie_pair();
    let admin_session =
        common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_eq!(admin_session.status, StatusCode::OK);

    let changed = common::send(
        &app,
        common::change_password_request_from(
            common::ip(60),
            Some(&setup_cookie),
            CURRENT_PASSWORD,
            NEW_PASSWORD,
        ),
    )
    .await;
    assert_eq!(changed.status, StatusCode::NO_CONTENT);

    let setup_me = common::send(&app, common::me_request(Some(&setup_cookie))).await;
    assert_eq!(setup_me.status, StatusCode::OK);
    let stale_admin = common::send(&app, common::admin_session_request(Some(&admin_cookie))).await;
    assert_unauthorized(&stale_admin, "stale admin session after change");
    assert_session_cleared(&stale_admin, "stale admin session after change");
    let stale_admin_endpoint = common::send(
        &app,
        common::management_api::roles_request(Some(&admin_cookie)),
    )
    .await;
    assert_unauthorized(&stale_admin_endpoint, "stale admin endpoint after change");
}
