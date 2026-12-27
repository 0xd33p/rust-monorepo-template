use axum::http::StatusCode;
use chrono::DateTime;
use notes_backend::features::rbac::Permission;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

use common::setup_api::{SETUP_TOKEN, admin_request, admin_request_without_token};

async fn setup_row(pool: &PgPool) -> (Option<DateTime<chrono::Utc>>, Option<Uuid>) {
    sqlx::query_as("select completed_at, owner_user_id from instance_setup where singleton = true")
        .fetch_one(pool)
        .await
        .expect("setup row")
}

async fn user_roles(pool: &PgPool, user_id: Uuid) -> Vec<Option<String>> {
    sqlx::query_scalar(
        r#"
        select r.key
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1
        order by r.key
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .expect("user roles")
}

#[sqlx::test]
async fn setup_admin_is_unavailable_when_token_is_not_configured(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), None).await;

    let response = common::send(
        &app,
        admin_request(
            "anything-long-enough",
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;

    assert_eq!(response.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(response.json()["error"]["code"], "setup_unavailable");
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn malformed_json_and_csrf_failures_are_rejected_before_setup(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;

    let malformed = common::send(&app, common::setup_api::admin_body_request("{\"token\":")).await;
    assert_eq!(malformed.status, StatusCode::BAD_REQUEST);
    assert_eq!(malformed.json()["error"]["code"], "bad_request");

    let request = axum::http::Request::builder()
        .method("POST")
        .uri("/api/setup/admin")
        .header("content-type", "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("sec-fetch-site", "same-origin")
        .body(axum::body::Body::from(
            json!({
                "token": SETUP_TOKEN,
                "email": "admin@example.com",
                "password": common::VALID_PASSWORD
            })
            .to_string(),
        ))
        .expect("valid request");
    let missing_csrf = common::send(&app, request).await;
    assert_eq!(missing_csrf.status, StatusCode::FORBIDDEN);
    assert_eq!(missing_csrf.json()["error"]["code"], "csrf_failed");

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn wrong_or_missing_token_is_rejected_without_creating_a_user(pool: PgPool) {
    let app = common::setup_with_setup_token(pool.clone(), Some(SETUP_TOKEN)).await;
    let wrong_token = "wrong-setup-token-0123456789";

    for request in [
        admin_request(wrong_token, "wrong@example.com", common::VALID_PASSWORD),
        admin_request("", "empty@example.com", common::VALID_PASSWORD),
        admin_request_without_token("missing@example.com", common::VALID_PASSWORD),
    ] {
        let response = common::send(&app, request).await;
        assert_eq!(response.status, StatusCode::FORBIDDEN);
        let body = response.json();
        assert_eq!(body["error"]["code"], "invalid_setup_token");
        assert!(!response.text().contains(wrong_token));
        assert!(!response.text().contains(SETUP_TOKEN));
    }

    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 0);
    assert_eq!(setup_row(&pool).await, (None, None));
}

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
        vec![Some("member".to_owned())]
    );
    assert_eq!(setup_row(&pool).await, (None, None));
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 1);
}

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
        vec![Some("member".to_owned())]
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

#[sqlx::test]
async fn setup_admin_is_rate_limited_per_ip(pool: PgPool) {
    let throttle = notes_backend::config::ThrottleConfig {
        auth_ip_max_requests: 1,
        auth_ip_window: std::time::Duration::from_secs(60),
        ..notes_backend::config::ThrottleConfig::default()
    };
    let app =
        common::setup_with_setup_token_and_throttle(pool.clone(), Some(SETUP_TOKEN), throttle)
            .await;

    let first = common::send(
        &app,
        common::setup_api::admin_request_from(
            common::ip(9),
            "wrong-token-0123456789",
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(first.status, StatusCode::FORBIDDEN);

    let second = common::send(
        &app,
        common::setup_api::admin_request_from(
            common::ip(9),
            SETUP_TOKEN,
            "admin@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(second.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(second.json()["error"]["code"], "rate_limited");
    assert_eq!(setup_row(&pool).await, (None, None));
}
