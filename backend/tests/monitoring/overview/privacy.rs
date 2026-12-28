use axum::http::StatusCode;
use sqlx::PgPool;

use super::register_admin;
use crate::common;

#[sqlx::test]
async fn overview_omits_credentials_sessions_queries_and_note_content(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "overview-secret-admin@example.com").await;

    let email = "secret-overview-user@example.com";
    let password = "Overview Secret Password 2026!";
    let title = "Private overview title 91bc";
    let body = "Private overview body 42de";

    let registered = common::send(&app, common::register_request(email, password)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let session_cookie = registered.session_set_cookie();
    let cookie = registered.session_cookie_pair();
    let session_id = cookie
        .strip_prefix("session=")
        .expect("session cookie value")
        .to_owned();

    let created = common::send(
        &app,
        common::notes::create_note_request(Some(&cookie), common::notes::note_payload(title, body)),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let note_id = created.json()["id"].as_str().expect("note id").to_owned();

    let listed = common::send(&app, common::notes::list_notes_request(Some(&cookie))).await;
    assert_eq!(listed.status, StatusCode::OK);
    let deleted = common::send(
        &app,
        common::notes::delete_note_request(Some(&cookie), &note_id),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);

    let query = common::send(
        &app,
        common::get("/api/auth/me?token=query-secret-overview"),
    )
    .await;
    assert_eq!(query.status, StatusCode::UNAUTHORIZED);

    let response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(response.status, StatusCode::OK);
    let text = response.text();
    for secret in [
        email,
        password,
        title,
        body,
        note_id.as_str(),
        cookie.as_str(),
        session_cookie.as_str(),
        session_id.as_str(),
        "query-secret-overview",
        "token=",
    ] {
        assert!(
            !text.contains(secret),
            "sensitive value {secret:?} leaked into overview:\n{text}"
        );
    }
    let parsed = response.json();
    let endpoints = parsed["endpoints"].as_array().expect("endpoints");
    assert!(
        endpoints
            .iter()
            .any(|endpoint| endpoint["route"] == "/api/notes"),
        "missing notes endpoint: {endpoints:?}"
    );
}
