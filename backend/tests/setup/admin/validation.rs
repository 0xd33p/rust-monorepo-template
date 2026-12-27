use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

use crate::common::database::{setup_row, user_roles};
use common::setup_api::{SETUP_TOKEN, admin_request};

#[sqlx::test]
async fn validation_and_email_conflicts_do_not_create_or_promote_users(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;

    let invalid_email = common::send(
        &app,
        admin_request(SETUP_TOKEN, "not-an-email", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(invalid_email.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(invalid_email.json()["error"]["code"], "validation_error");
    assert_eq!(invalid_email.json()["error"]["field"], "email");

    let invalid_password = common::send(
        &app,
        admin_request(SETUP_TOKEN, "admin@example.com", "short"),
    )
    .await;
    assert_eq!(invalid_password.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(invalid_password.json()["error"]["code"], "validation_error");
    assert_eq!(invalid_password.json()["error"]["field"], "password");

    let member = common::send(
        &app,
        common::register_request("existing@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(member.status, StatusCode::CREATED);
    let member_id =
        Uuid::parse_str(member.json()["id"].as_str().expect("member id")).expect("UUID");

    let taken = common::send(
        &app,
        admin_request(
            SETUP_TOKEN,
            " Existing@Example.com ",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(taken.status, StatusCode::CONFLICT);
    assert_eq!(taken.json()["error"]["code"], "email_taken");
    assert_eq!(taken.json()["error"]["field"], "email");

    assert_eq!(
        user_roles(&pool, member_id).await,
        vec!["member".to_owned()]
    );
    assert_eq!(setup_row(&pool).await, (None, None));
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 1);
}

#[sqlx::test]
async fn registration_stays_open_before_setup_and_keeps_member_access_afterward(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;

    let registered = common::send(
        &app,
        common::register_request("member-before@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let member_id =
        Uuid::parse_str(registered.json()["id"].as_str().expect("member id")).expect("member UUID");
    let member_cookie = registered.session_cookie_pair();

    let status_before = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(status_before.json()["required"], true);

    let setup = common::send(
        &app,
        admin_request(SETUP_TOKEN, "admin@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(setup.status, StatusCode::CREATED);

    assert_eq!(
        user_roles(&pool, member_id).await,
        vec!["member".to_owned()]
    );
    let me = common::send(&app, common::me_request(Some(&member_cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email"], "member-before@example.com");
    let notes = common::send(
        &app,
        common::notes::list_notes_request(Some(&member_cookie)),
    )
    .await;
    assert_eq!(notes.status, StatusCode::OK);
}
