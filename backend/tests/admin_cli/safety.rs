use sqlx::PgPool;

use crate::common;
use crate::common::database::{setup_row, user_roles};
use crate::support::{self, database_url, register, run, stderr, stdout};

#[sqlx::test]
async fn missing_email_argument_and_unknown_email_fail_without_creating_a_user(pool: PgPool) {
    let database_url = database_url(&pool).await;
    let users_before: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");

    let missing_argument = run(&database_url, &["admin", "grant"], "y\n");
    assert_eq!(missing_argument.status.code(), Some(2));
    assert!(
        stderr(&missing_argument).contains("usage: notes-backend admin grant <email>"),
        "stderr was: {}",
        stderr(&missing_argument)
    );

    let unknown_email = run(
        &database_url,
        &["admin", "grant", "  Missing@Example.com "],
        "y\n",
    );
    assert_eq!(unknown_email.status.code(), Some(1));
    assert!(
        stderr(&unknown_email).contains("no user found for email missing@example.com"),
        "stderr was: {}",
        stderr(&unknown_email)
    );

    let users_after: i64 = sqlx::query_scalar("select count(*) from users")
        .fetch_one(&pool)
        .await
        .expect("user count");
    assert_eq!(users_after, users_before);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn declined_confirmation_aborts_without_changing_roles_or_setup(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let user_id = register(&app, "declined@example.com").await;
    let database_url = database_url(&pool).await;

    let output = run(
        &database_url,
        &["admin", "grant", "declined@example.com"],
        "n\n",
    );

    assert_eq!(output.status.code(), Some(1));
    let stderr_text = stderr(&output);
    assert!(
        stderr_text.contains("grant cancelled; no changes were made"),
        "stderr was: {stderr_text}"
    );
    assert!(stdout(&output).contains(&user_id.to_string()));
    assert_eq!(user_roles(&pool, user_id).await, vec!["member".to_owned()]);
    assert_eq!(setup_row(&pool).await, (None, None));
}

#[sqlx::test]
async fn cli_output_omits_environment_secrets(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let _user_id = register(&app, "no-secrets@example.com").await;
    let database_url = database_url(&pool).await;
    let setup_token = "setup-token-secret-for-cli-0123456789";

    let output = support::run_with_env(
        &database_url,
        &["admin", "grant", "no-secrets@example.com"],
        "y\n",
        &[("SETUP_TOKEN", setup_token)],
    );

    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );
    let output_text = format!("{}{}", stdout(&output), stderr(&output));
    assert!(
        !output_text.contains(setup_token),
        "output was: {output_text}"
    );
    assert!(
        !output_text.contains(common::VALID_PASSWORD),
        "output was: {output_text}"
    );
}
