use axum::http::StatusCode;
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;
use crate::common::database::{setup_row, user_roles};
use crate::support::{self, database_url, register, run, stderr};

#[sqlx::test]
async fn cli_grant_prevents_onboarding_from_completing_setup(pool: PgPool) {
    let app =
        common::setup_with_setup_token(pool.clone(), Some(common::setup_api::SETUP_TOKEN)).await;
    let user_id = register(&app, "cli-first@example.com").await;
    let database_url = database_url(&pool).await;

    let output = run(
        &database_url,
        &["admin", "grant", "cli-first@example.com"],
        "yes\n",
    );
    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );

    let onboarding = common::send(
        &app,
        common::setup_api::admin_request(
            common::setup_api::SETUP_TOKEN,
            "onboarding@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(onboarding.status, StatusCode::CONFLICT);
    assert_eq!(onboarding.json()["error"]["code"], "setup_completed");

    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(user_id));
    let user_count: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(user_count, 1);
}

#[sqlx::test]
async fn onboarding_completing_setup_while_cli_awaits_confirmation_wins(pool: PgPool) {
    let app =
        common::setup_with_setup_token(pool.clone(), Some(common::setup_api::SETUP_TOKEN)).await;
    let user_id = register(&app, "late-cli@example.com").await;
    let database_url = database_url(&pool).await;

    let mut cli =
        support::InteractiveCli::spawn(&database_url, &["admin", "grant", "late-cli@example.com"]);
    let details = cli.read_user_details();
    assert!(details.contains(&user_id.to_string()));

    let onboarding = common::send(
        &app,
        common::setup_api::admin_request(
            common::setup_api::SETUP_TOKEN,
            "onboarding@example.com",
            common::VALID_PASSWORD,
        ),
    )
    .await;
    assert_eq!(onboarding.status, StatusCode::CREATED);
    let onboarding_id =
        Uuid::parse_str(onboarding.json()["id"].as_str().expect("owner id")).expect("UUID");

    let output = cli.confirm("y\n");
    assert_eq!(output.status.code(), Some(1));
    let stderr_text = stderr(&output);
    assert!(
        stderr_text.contains("setup was completed by another request; no changes were made"),
        "stderr was: {stderr_text}"
    );
    assert_eq!(user_roles(&pool, user_id).await, vec!["member".to_owned()]);
    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(onboarding_id));
}

#[sqlx::test]
async fn onboarding_and_cli_contend_for_setup_lock_with_one_winner(pool: PgPool) {
    let app =
        common::setup_with_setup_token(pool.clone(), Some(common::setup_api::SETUP_TOKEN)).await;
    let target_id = register(&app, "contended-cli@example.com").await;
    let database_url = database_url(&pool).await;

    let mut holder = pool.begin().await.expect("lock holder transaction");
    sqlx::query("select completed_at from instance_setup where singleton = true for update")
        .execute(&mut *holder)
        .await
        .expect("hold setup lock");

    let mut cli = support::InteractiveCli::spawn(
        &database_url,
        &["admin", "grant", "contended-cli@example.com"],
    );
    let details = cli.read_user_details();
    assert!(details.contains(&target_id.to_string()));
    cli.confirm_without_waiting("y\n");

    let app_for_onboarding = app.clone();
    let onboarding_task = tokio::spawn(async move {
        common::send(
            &app_for_onboarding,
            common::setup_api::admin_request(
                common::setup_api::SETUP_TOKEN,
                "contended-onboarding@example.com",
                common::VALID_PASSWORD,
            ),
        )
        .await
    });

    support::wait_for_lock_waiters(&pool, 2).await;
    holder.commit().await.expect("release setup lock");

    let cli_output = cli.wait();
    let onboarding = onboarding_task.await.expect("onboarding task");
    let cli_won = cli_output.status.code() == Some(0);
    let onboarding_won = onboarding.status == StatusCode::CREATED;
    assert!(
        cli_won ^ onboarding_won,
        "cli exit {:?}, onboarding status {}",
        cli_output.status.code(),
        onboarding.status
    );

    let (completed_at, owner_user_id) = setup_row(&pool).await;
    assert!(completed_at.is_some());
    if cli_won {
        assert_eq!(onboarding.status, StatusCode::CONFLICT);
        assert_eq!(onboarding.json()["error"]["code"], "setup_completed");
        assert_eq!(owner_user_id, Some(target_id));
        assert_eq!(
            user_roles(&pool, target_id).await,
            vec!["admin".to_owned(), "member".to_owned()]
        );
        let user_count: i64 = sqlx::query_scalar("select count(*) from users")
            .fetch_one(&pool)
            .await
            .expect("user count");
        assert_eq!(user_count, 1);
    } else {
        assert_eq!(cli_output.status.code(), Some(1));
        let stderr_text = stderr(&cli_output);
        assert!(
            stderr_text.contains("setup was completed by another request; no changes were made"),
            "stderr was: {stderr_text}"
        );
        let onboarding_id =
            Uuid::parse_str(onboarding.json()["id"].as_str().expect("owner id")).expect("UUID");
        assert_eq!(owner_user_id, Some(onboarding_id));
        assert_eq!(
            user_roles(&pool, target_id).await,
            vec!["member".to_owned()]
        );
    }
}
