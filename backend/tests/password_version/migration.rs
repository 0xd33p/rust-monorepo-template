use sqlx::{
    PgPool,
    migrate::{Migration, Migrator},
};

const PASSWORD_VERSION_VERSION: i64 = 20261229162558;

#[sqlx::test]
async fn password_version_defaults_to_one_and_must_be_positive(pool: PgPool) {
    let user_id = insert_test_user(&pool, "version-default@example.com").await;
    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("password version");
    assert_eq!(version, 1);

    for (label, statement) in [
        ("0", "update users set password_version = 0 where id = $1"),
        ("-1", "update users set password_version = -1 where id = $1"),
    ] {
        let update = sqlx::query(statement).bind(user_id).execute(&pool).await;
        assert!(
            update.is_err(),
            "password_version = {label} must be rejected"
        );
    }
}

#[sqlx::test(migrations = false)]
async fn password_version_migration_upgrades_existing_users(pool: PgPool) {
    let template = sqlx::migrate!("./migrations");
    let previous: Vec<Migration> = template
        .iter()
        .filter(|migration| migration.version < PASSWORD_VERSION_VERSION)
        .cloned()
        .collect();
    Migrator::with_migrations(previous)
        .run(&pool)
        .await
        .expect("previous migrations");
    let user_id = insert_test_user(&pool, "upgrade-version@example.com").await;

    Migrator::with_migrations(template.iter().cloned().collect())
        .run(&pool)
        .await
        .expect("upgrade applies password version migration");

    let version: i32 = sqlx::query_scalar("select password_version from users where id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("existing user password version");
    assert_eq!(version, 1);

    Migrator::with_migrations(template.iter().cloned().collect())
        .run(&pool)
        .await
        .expect("repeated migration is safe");
}

async fn insert_test_user(pool: &PgPool, email: &str) -> uuid::Uuid {
    sqlx::query_scalar(
        "insert into users (email, password_hash) values ($1, '$argon2id$v=19$m=19456,t=2,p=1$test$test') returning id",
    )
    .bind(email)
    .fetch_one(pool)
    .await
    .expect("insert user")
}
