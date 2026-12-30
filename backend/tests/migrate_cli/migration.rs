use std::fs;

use sqlx::PgPool;

use crate::support::{TempDir, binary, database_url, run, run_command, stderr, stdout};

#[sqlx::test(migrations = false)]
async fn fresh_database_is_migrated_without_starting_the_server(pool: PgPool) {
    let database_url = database_url(&pool).await;

    let output = run(&database_url, &["migrate"]);

    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );
    assert!(stdout(&output).contains("Migrations complete."));

    let applied: i64 = sqlx::query_scalar("select count(*) from _sqlx_migrations where success")
        .fetch_one(&pool)
        .await
        .expect("applied migrations");
    let expected = sqlx::migrate!("./migrations").iter().count() as i64;
    assert_eq!(applied, expected);

    for relation in ["users", "instance_setup", "notes", "tower_sessions.session"] {
        let exists: bool = sqlx::query_scalar("select to_regclass($1::text) is not null")
            .bind(relation)
            .fetch_one(&pool)
            .await
            .expect("relation lookup");
        assert!(exists, "expected {relation} to exist after migrate");
    }
}

#[sqlx::test(migrations = false)]
async fn migrate_is_idempotent_on_an_already_migrated_database(pool: PgPool) {
    let database_url = database_url(&pool).await;

    let first = run(&database_url, &["migrate"]);
    assert_eq!(
        first.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&first)
    );
    let applied_after_first: i64 =
        sqlx::query_scalar("select count(*) from _sqlx_migrations where success")
            .fetch_one(&pool)
            .await
            .expect("applied migrations");
    sqlx::query("insert into users (email, password_hash) values ($1, $2)")
        .bind("existing@example.com")
        .bind("$argon2id$v=19$m=19456,t=2,p=1$test$test")
        .execute(&pool)
        .await
        .expect("existing user");

    let second = run(&database_url, &["migrate"]);

    assert_eq!(
        second.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&second)
    );
    let applied_after_second: i64 =
        sqlx::query_scalar("select count(*) from _sqlx_migrations where success")
            .fetch_one(&pool)
            .await
            .expect("applied migrations");
    assert_eq!(applied_after_second, applied_after_first);
    let existing_users: i64 = sqlx::query_scalar("select count(*) from users where email = $1")
        .bind("existing@example.com")
        .fetch_one(&pool)
        .await
        .expect("existing user preserved");
    assert_eq!(existing_users, 1);
}

#[sqlx::test(migrations = false)]
async fn migrate_reads_database_url_from_local_dotenv(pool: PgPool) {
    let database_url = database_url(&pool).await;
    let dir = TempDir::new();
    fs::write(
        dir.path().join(".env"),
        format!("DATABASE_URL={database_url}\n"),
    )
    .expect("write dotenv file");
    let mut command = binary(dir.path());
    command.env_remove("DATABASE_URL").arg("migrate");

    let output = run_command(command);

    assert_eq!(
        output.status.code(),
        Some(0),
        "stderr was: {}",
        stderr(&output)
    );
    let exists: bool = sqlx::query_scalar("select to_regclass('users') is not null")
        .fetch_one(&pool)
        .await
        .expect("users relation");
    assert!(exists);
}
