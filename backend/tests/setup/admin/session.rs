use axum::http::StatusCode;
use sqlx::PgPool;

use crate::common;

use crate::common::database::setup_row;
use common::setup_api::{SETUP_TOKEN, admin_request};

#[sqlx::test]
async fn session_failure_after_commit_keeps_setup_complete_and_login_works(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;
    let email = "session-fail@example.com";
    let password = "session fail password 2026";

    sqlx::query(
        r#"
        create function fail_session_insert() returns trigger
        language plpgsql
        as $$
        begin
            raise exception 'session insert blocked';
        end;
        $$;
        "#,
    )
    .execute(&pool)
    .await
    .expect("failure function");
    sqlx::query(
        r#"
        create trigger fail_session_insert
        before insert on tower_sessions.session
        for each row execute function fail_session_insert();
        "#,
    )
    .execute(&pool)
    .await
    .expect("failure trigger");

    let response = common::send(&app, admin_request(SETUP_TOKEN, email, password)).await;
    assert_eq!(response.status, StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(response.json()["error"]["code"], "internal_error");

    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert!(owner_user_id.is_some());

    sqlx::query("drop trigger fail_session_insert on tower_sessions.session")
        .execute(&pool)
        .await
        .expect("drop trigger");
    sqlx::query("drop function fail_session_insert()")
        .execute(&pool)
        .await
        .expect("drop function");

    let login = common::send(&app, common::login_request(email, password)).await;
    assert_eq!(login.status, StatusCode::OK);
    let cookie = login.session_cookie_pair();
    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email"], email);
}
