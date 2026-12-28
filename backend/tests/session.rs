mod common;

use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;

async fn registered_cookie(app: &axum::Router) -> String {
    let response = common::send(
        app,
        common::register_request("session@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED);
    response.session_cookie_pair()
}

#[sqlx::test]
async fn me_returns_the_signed_in_user_and_requires_a_session(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let register = common::send(
        &app,
        common::register_request("me@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(register.status, StatusCode::CREATED);
    let user = register.json();
    let cookie = register.session_cookie_pair();

    let mut expected = user;
    expected.as_object_mut().expect("user object").insert(
        "permissions".to_owned(),
        json!(common::database::role_permission_codes(&pool, "member").await),
    );

    let first = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(first.status, StatusCode::OK);
    assert_eq!(first.json(), expected);

    let refresh = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(refresh.status, StatusCode::OK);
    assert_eq!(refresh.json(), expected);

    let anonymous = common::send(&app, common::me_request(None)).await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);
    assert_eq!(anonymous.json()["error"]["code"], "unauthorized");

    let unknown = common::send(
        &app,
        common::me_request(Some("session=AAAAAAAAAAAAAAAAAAAAAA")),
    )
    .await;
    assert_eq!(unknown.status, StatusCode::UNAUTHORIZED);
    assert_eq!(unknown.json()["error"]["code"], "unauthorized");
}

#[sqlx::test]
async fn logout_revokes_the_session_and_clears_the_cookie(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let cookie = registered_cookie(&app).await;

    let logout = common::send(&app, common::logout_request(Some(&cookie))).await;

    assert_eq!(logout.status, StatusCode::NO_CONTENT);
    assert!(logout.body.is_empty());
    let set_cookie = logout.session_set_cookie();
    assert!(
        set_cookie.to_ascii_lowercase().contains("max-age=0")
            || set_cookie.contains("Expires=Thu, 01 Jan 1970")
    );

    let session_count: i64 = sqlx::query_scalar("select count(*) from tower_sessions.session")
        .fetch_one(&pool)
        .await
        .expect("session count");
    assert_eq!(session_count, 0);

    let after_logout = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(after_logout.status, StatusCode::UNAUTHORIZED);
    assert_eq!(after_logout.json()["error"]["code"], "unauthorized");
}

#[sqlx::test]
async fn logout_requires_authentication(pool: PgPool) {
    let app = common::setup(pool).await;

    let logout = common::send(&app, common::logout_request(None)).await;
    let body = logout.json();

    assert_eq!(logout.status, StatusCode::UNAUTHORIZED);
    assert_eq!(body["error"]["code"], "unauthorized");
}
