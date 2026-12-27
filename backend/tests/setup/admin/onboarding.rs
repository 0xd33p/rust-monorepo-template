use axum::http::StatusCode;
use chrono::DateTime;
use notes_backend::features::rbac::Permission;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

use super::{setup_row, user_roles};
use common::setup_api::{SETUP_TOKEN, admin_request};

#[sqlx::test]
async fn successful_setup_creates_admin_owner_and_signs_in(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;
    let password = "setup admin password 2026";

    let registered = common::send(
        &app,
        common::register_request("before-setup@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let member_id =
        Uuid::parse_str(registered.json()["id"].as_str().expect("member id")).expect("member UUID");

    let response = common::send(
        &app,
        admin_request(SETUP_TOKEN, "  Admin@Example.COM  ", password),
    )
    .await;

    assert_eq!(response.status, StatusCode::CREATED);
    let body = response.json();
    assert_eq!(body["email"], "admin@example.com");
    let admin_id = Uuid::parse_str(body["id"].as_str().expect("admin id")).expect("admin UUID");
    DateTime::parse_from_rfc3339(body["created_at"].as_str().expect("created_at"))
        .expect("RFC 3339 timestamp");
    assert_eq!(
        body.as_object()
            .expect("object")
            .keys()
            .cloned()
            .collect::<Vec<_>>(),
        vec!["created_at", "email", "id"]
    );
    assert!(!response.text().contains(password));
    assert!(!response.text().contains(SETUP_TOKEN));

    let cookie = response.session_cookie_pair();
    let me = common::send(&app, common::me_request(Some(&cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    assert_eq!(me.json()["email"], "admin@example.com");

    let created_note = common::send(
        &app,
        common::notes::create_note_request(
            Some(&cookie),
            common::notes::note_payload("Admin note", "body"),
        ),
    )
    .await;
    assert_eq!(created_note.status, StatusCode::CREATED);
    let listed = common::send(&app, common::notes::list_notes_request(Some(&cookie))).await;
    assert_eq!(listed.status, StatusCode::OK);
    assert_eq!(listed.json().as_array().expect("notes array").len(), 1);

    assert_eq!(
        user_roles(&pool, admin_id).await,
        vec![Some("admin".to_owned())]
    );
    assert_eq!(
        user_roles(&pool, member_id).await,
        vec![Some("member".to_owned())]
    );

    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(admin_id));

    let password_hash: String = sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(admin_id)
        .fetch_one(&pool)
        .await
        .expect("admin password hash");
    assert!(password_hash.starts_with("$argon2id$v=19$m=19456,t=2,p=1$"));
    assert!(!password_hash.contains(password));

    let status = common::send(&app, common::setup_api::status_request()).await;
    assert_eq!(
        status.json(),
        json!({ "required": false, "token_configured": true })
    );

    let grant_count: i64 = sqlx::query_scalar(
        r#"
        select count(*)
        from user_roles ur
        join role_permissions rp on rp.role_id = ur.role_id
        where ur.user_id = $1
        "#,
    )
    .bind(admin_id)
    .fetch_one(&pool)
    .await
    .expect("admin grant count");
    assert_eq!(grant_count, Permission::ALL.len() as i64);
}

#[sqlx::test]
async fn replay_after_completion_fails_even_without_remaining_admin(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;
    let first = common::send(
        &app,
        admin_request(SETUP_TOKEN, "owner@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(first.status, StatusCode::CREATED);
    let owner_id = Uuid::parse_str(first.json()["id"].as_str().expect("owner id")).expect("UUID");

    sqlx::query("delete from user_roles where user_id = $1")
        .bind(owner_id)
        .execute(&pool)
        .await
        .expect("remove admin assignment");

    let replay = common::send(
        &app,
        admin_request(SETUP_TOKEN, "second@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(replay.status, StatusCode::CONFLICT);
    assert_eq!(replay.json()["error"]["code"], "setup_completed");

    let app_without_token = common::setup_with_setup_token(pool.clone(), None).await;
    let replay_without_configured_token = common::send(
        &app_without_token,
        admin_request("", "third@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(replay_without_configured_token.status, StatusCode::CONFLICT);
    assert_eq!(
        replay_without_configured_token.json()["error"]["code"],
        "setup_completed"
    );

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 1);
    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(owner_id));
}

#[sqlx::test]
async fn concurrent_setup_requests_create_one_admin(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;

    let first_request = admin_request(
        SETUP_TOKEN,
        "first-admin@example.com",
        common::VALID_PASSWORD,
    );
    let second_request = admin_request(
        SETUP_TOKEN,
        "second-admin@example.com",
        common::VALID_PASSWORD,
    );
    let (first, second) = tokio::join!(
        common::send(&app, first_request),
        common::send(&app, second_request)
    );

    let statuses = [first.status, second.status];
    assert!(
        statuses.contains(&StatusCode::CREATED),
        "statuses were {statuses:?}"
    );
    assert!(
        statuses.contains(&StatusCode::CONFLICT),
        "statuses were {statuses:?}"
    );
    let conflict = if first.status == StatusCode::CONFLICT {
        &first
    } else {
        &second
    };
    assert_eq!(conflict.json()["error"]["code"], "setup_completed");

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 1);
    let admin_count: i64 = sqlx::query_scalar(
        r#"
        select count(*)
        from user_roles ur
        join roles r on r.id = ur.role_id
        where r.key = 'admin'
        "#,
    )
    .fetch_one(&pool)
    .await
    .expect("admin count");
    assert_eq!(admin_count, 1);

    let winner = if first.status == StatusCode::CREATED {
        &first
    } else {
        &second
    };
    let owner_id = Uuid::parse_str(winner.json()["id"].as_str().expect("winner id")).expect("UUID");
    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(owner_id));
}
