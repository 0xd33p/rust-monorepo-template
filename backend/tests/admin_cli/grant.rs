use axum::http::StatusCode;
use chrono::DateTime;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;
use crate::common::database::{setup_row, user_roles};
use crate::support::{database_url, register, run, stderr, stdout};

#[sqlx::test]
async fn admin_grant_leaves_email_verification_untouched(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user_id = register(&app, "grant-verification@example.com").await;
    let database_url = database_url(&pool).await;

    let output = run(
        &database_url,
        &["admin", "grant", "grant-verification@example.com"],
        "y\n",
    );
    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );
    let verified_at: Option<DateTime<chrono::Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("email_verified_at");
    assert!(verified_at.is_none());
}

#[sqlx::test]
async fn confirmed_grant_shows_user_grants_admin_and_completes_pending_setup(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user_id = register(&app, "granted@example.com").await;
    let created_at: DateTime<chrono::Utc> =
        sqlx::query_scalar("select created_at from users where id = $1")
            .bind(user_id)
            .fetch_one(&pool)
            .await
            .expect("user created_at");
    let database_url = database_url(&pool).await;

    let output = run(
        &database_url,
        &["admin", "grant", "  Granted@Example.COM "],
        "y\n",
    );

    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );
    let stdout_text = stdout(&output);
    assert!(stdout_text.contains(&format!("User ID: {user_id}")));
    assert!(stdout_text.contains("Email: granted@example.com"));
    assert!(stdout_text.contains(&format!("Created at: {}", created_at.to_rfc3339())));
    assert!(stdout_text.contains("Grant the built-in admin role to this user? [y/N]"));
    assert!(stdout_text.contains("Admin role granted to granted@example.com and setup completed."));
    assert_eq!(
        user_roles(&pool, user_id).await,
        vec!["admin".to_owned(), "member".to_owned()]
    );
    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(user_id));
    let output_text = format!("{stdout_text}{}", stderr(&output));
    assert!(!output_text.contains(common::VALID_PASSWORD));
}

#[sqlx::test]
async fn granting_an_existing_admin_is_idempotent_and_keeps_setup_owner(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user_id = register(&app, "already-admin@example.com").await;
    let database_url = database_url(&pool).await;

    let first = run(
        &database_url,
        &["admin", "grant", "already-admin@example.com"],
        "y\n",
    );
    assert_eq!(
        first.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&first)
    );
    let (completed_at, owner_user_id) = setup_row(&pool).await;

    let second = run(
        &database_url,
        &["admin", "grant", "already-admin@example.com"],
        "y\n",
    );
    assert_eq!(
        second.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&second)
    );
    assert!(stdout(&second).contains("already has the admin role"));

    assert_eq!(
        user_roles(&pool, user_id).await,
        vec!["admin".to_owned(), "member".to_owned()]
    );
    let admin_assignments: i64 = sqlx::query_scalar(
        r#"
        select count(*)
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1 and r.key = 'admin'
        "#,
    )
    .bind(user_id)
    .fetch_one(&pool)
    .await
    .expect("admin assignments");
    assert_eq!(admin_assignments, 1);
    assert_eq!(setup_row(&pool).await, (completed_at, owner_user_id));
}

#[sqlx::test]
async fn completed_setup_recovery_grants_member_admin_without_transferring_owner(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let onboarding = common::send(
        &app,
        common::setup_api::admin_request("owner@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(onboarding.status, StatusCode::CREATED);
    let owner_id =
        Uuid::parse_str(onboarding.json()["id"].as_str().expect("owner id")).expect("UUID");
    let setup_after_onboarding = setup_row(&pool).await;

    let member_id = register(&app, "recover@example.com").await;
    let database_url = database_url(&pool).await;
    let output = run(
        &database_url,
        &["admin", "grant", "recover@example.com"],
        "y\n",
    );
    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );
    assert!(stdout(&output).contains("Admin role granted to recover@example.com."));

    assert_eq!(
        user_roles(&pool, member_id).await,
        vec!["admin".to_owned(), "member".to_owned()]
    );
    assert_eq!(setup_row(&pool).await, setup_after_onboarding);
    assert_eq!(setup_after_onboarding.1, Some(owner_id));
}
