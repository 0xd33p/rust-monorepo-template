use sqlx::{
    PgPool, SqlSafeStr,
    migrate::{Migration, MigrationType, Migrator},
};

const PRE_LATE_TEMPLATE_VERSION: i64 = 20261228000001;
const LATE_TEMPLATE_VERSION: i64 = 20261228161523;
const PRODUCT_MIGRATION_VERSION: i64 = 20261229000000;
const PASSWORD_RESET_TOKENS_VERSION: i64 = 20261229051020;
const EMAIL_VERIFICATION_VERSION: i64 = 20261229184000;

#[sqlx::test(migrations = false)]
async fn template_migration_older_than_applied_product_migration_still_applies(pool: PgPool) {
    let template = sqlx::migrate!("./migrations");
    let product_migration = Migration::new(
        PRODUCT_MIGRATION_VERSION,
        "create_products".into(),
        MigrationType::Simple,
        "create table products (id uuid primary key default gen_random_uuid(), name text not null); insert into products (name) values ('Existing project');"
            .into_sql_str(),
        false,
    );

    let mut product_migrations: Vec<Migration> = template
        .iter()
        .filter(|migration| migration.version <= PRE_LATE_TEMPLATE_VERSION)
        .cloned()
        .collect();
    product_migrations.push(product_migration.clone());
    Migrator::with_migrations(product_migrations)
        .run(&pool)
        .await
        .expect("product migrations before template update");

    sqlx::query(
        "insert into permissions (code, description) values ('products:read', 'Read products')",
    )
    .execute(&pool)
    .await
    .expect("product permission");

    let denied_member_grant = sqlx::query(
        r#"
        insert into role_permissions (role_id, permission_code)
        select id, 'products:read' from roles where key = 'member'
        "#,
    )
    .execute(&pool)
    .await;
    assert!(
        denied_member_grant.is_err(),
        "late template migration must not be applied before the update"
    );

    let mut upgraded_migrations: Vec<Migration> = template.iter().cloned().collect();
    upgraded_migrations.push(product_migration);
    Migrator::with_migrations(upgraded_migrations)
        .run(&pool)
        .await
        .expect("template update applies older migration");

    let late_migration_applied: bool = sqlx::query_scalar(
        "select exists (select 1 from _sqlx_migrations where version = $1 and success)",
    )
    .bind(LATE_TEMPLATE_VERSION)
    .fetch_one(&pool)
    .await
    .expect("late template migration record");
    assert!(late_migration_applied);

    let products: Vec<String> = sqlx::query_scalar("select name from products order by name")
        .fetch_all(&pool)
        .await
        .expect("product rows");
    assert_eq!(products, vec!["Existing project".to_owned()]);

    sqlx::query(
        r#"
        insert into role_permissions (role_id, permission_code)
        select id, 'products:read' from roles where key = 'member'
        "#,
    )
    .execute(&pool)
    .await
    .expect("late template migration allows ordinary member permission");
}

#[sqlx::test]
async fn password_reset_tokens_table_enforces_constraints_and_cascades(pool: PgPool) {
    let user_a = insert_test_user(&pool, "reset-a@example.com").await;
    let user_b = insert_test_user(&pool, "reset-b@example.com").await;
    let hash = "a".repeat(64);

    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '30 minutes')",
    )
    .bind(user_a)
    .bind(&hash)
    .execute(&pool)
    .await
    .expect("reset token row");

    let duplicate_hash = sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '30 minutes')",
    )
    .bind(user_b)
    .bind(&hash)
    .execute(&pool)
    .await;
    assert!(duplicate_hash.is_err(), "token hash must be unique");

    let invalid_hash = sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, expires_at) values ($1, 'short', now() + interval '30 minutes')",
    )
    .bind(user_b)
    .execute(&pool)
    .await;
    assert!(invalid_hash.is_err(), "token hash must be 64 characters");

    let invalid_expiry = sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now(), now() - interval '1 minute')",
    )
    .bind(user_b)
    .bind("b".repeat(64))
    .execute(&pool)
    .await;
    assert!(invalid_expiry.is_err(), "expiry must be after creation");

    sqlx::query("delete from users where id = $1")
        .bind(user_a)
        .execute(&pool)
        .await
        .expect("delete user");
    let remaining: i64 =
        sqlx::query_scalar("select count(*) from password_reset_tokens where user_id = $1")
            .bind(user_a)
            .fetch_one(&pool)
            .await
            .expect("remaining tokens");
    assert_eq!(remaining, 0, "deleting a User cascades reset tokens");
}

#[sqlx::test(migrations = false)]
async fn password_reset_tokens_migration_upgrades_existing_database(pool: PgPool) {
    let template = sqlx::migrate!("./migrations");
    let previous: Vec<Migration> = template
        .iter()
        .filter(|migration| migration.version < PASSWORD_RESET_TOKENS_VERSION)
        .cloned()
        .collect();
    Migrator::with_migrations(previous)
        .run(&pool)
        .await
        .expect("previous migrations");
    let user_id = insert_test_user(&pool, "upgrade-reset@example.com").await;

    Migrator::with_migrations(template.iter().cloned().collect())
        .run(&pool)
        .await
        .expect("upgrade applies password reset migration");

    let email: String = sqlx::query_scalar("select email from users where id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("existing user preserved");
    assert_eq!(email, "upgrade-reset@example.com");

    sqlx::query(
        "insert into password_reset_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '30 minutes')",
    )
    .bind(user_id)
    .bind("c".repeat(64))
    .execute(&pool)
    .await
    .expect("token for existing user");

    sqlx::query("delete from users where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("delete upgraded user");
    let remaining: i64 = sqlx::query_scalar("select count(*) from password_reset_tokens")
        .fetch_one(&pool)
        .await
        .expect("remaining tokens");
    assert_eq!(remaining, 0);
}

#[sqlx::test]
async fn email_verification_tokens_table_enforces_constraints_and_cascades(pool: PgPool) {
    let user_a = insert_test_user(&pool, "verify-a@example.com").await;
    let user_b = insert_test_user(&pool, "verify-b@example.com").await;
    let hash = "d".repeat(64);

    let nullable: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(user_a)
            .fetch_one(&pool)
            .await
            .expect("new user verified timestamp");
    assert!(nullable.is_none(), "new users start unverified");

    sqlx::query(
        "insert into email_verification_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '24 hours')",
    )
    .bind(user_a)
    .bind(&hash)
    .execute(&pool)
    .await
    .expect("verification token row");

    let duplicate_hash = sqlx::query(
        "insert into email_verification_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '24 hours')",
    )
    .bind(user_b)
    .bind(&hash)
    .execute(&pool)
    .await;
    assert!(duplicate_hash.is_err(), "token hash must be unique");

    let invalid_hash = sqlx::query(
        "insert into email_verification_tokens (user_id, token_hash, expires_at) values ($1, 'short', now() + interval '24 hours')",
    )
    .bind(user_b)
    .execute(&pool)
    .await;
    assert!(invalid_hash.is_err(), "token hash must be 64 characters");

    let non_hex_hash = sqlx::query(
        "insert into email_verification_tokens (user_id, token_hash, expires_at) values ($1, $2, now() + interval '24 hours')",
    )
    .bind(user_b)
    .bind("g".repeat(64))
    .execute(&pool)
    .await;
    assert!(
        non_hex_hash.is_err(),
        "token hash must be lowercase hexadecimal"
    );

    let invalid_expiry = sqlx::query(
        "insert into email_verification_tokens (user_id, token_hash, created_at, expires_at) values ($1, $2, now(), now() - interval '1 minute')",
    )
    .bind(user_b)
    .bind("e".repeat(64))
    .execute(&pool)
    .await;
    assert!(invalid_expiry.is_err(), "expiry must be after creation");

    let index_exists: bool = sqlx::query_scalar(
        "select exists (select 1 from pg_indexes where indexname = 'email_verification_tokens_expires_at_idx')",
    )
    .fetch_one(&pool)
    .await
    .expect("expires at index");
    assert!(index_exists);

    sqlx::query("delete from users where id = $1")
        .bind(user_a)
        .execute(&pool)
        .await
        .expect("delete user");
    let remaining: i64 =
        sqlx::query_scalar("select count(*) from email_verification_tokens where user_id = $1")
            .bind(user_a)
            .fetch_one(&pool)
            .await
            .expect("remaining tokens");
    assert_eq!(remaining, 0, "deleting a User cascades verification tokens");
}

#[sqlx::test(migrations = false)]
async fn email_verification_migration_backfills_existing_users_as_verified(pool: PgPool) {
    let template = sqlx::migrate!("./migrations");
    let previous: Vec<Migration> = template
        .iter()
        .filter(|migration| migration.version < EMAIL_VERIFICATION_VERSION)
        .cloned()
        .collect();
    Migrator::with_migrations(previous)
        .run(&pool)
        .await
        .expect("previous migrations");
    let created_at = chrono::DateTime::parse_from_rfc3339("2026-12-01T10:00:00Z")
        .expect("fixed timestamp")
        .with_timezone(&chrono::Utc);
    let existing_id: uuid::Uuid = sqlx::query_scalar(
        "insert into users (email, password_hash, created_at) values ($1, '$argon2id$v=19$m=19456,t=2,p=1$test$test', $2) returning id",
    )
    .bind("existing-verification@example.com")
    .bind(created_at)
    .fetch_one(&pool)
    .await
    .expect("existing user");

    Migrator::with_migrations(template.iter().cloned().collect())
        .run(&pool)
        .await
        .expect("upgrade applies email verification migration");

    let verified_at: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(existing_id)
            .fetch_one(&pool)
            .await
            .expect("backfilled verified timestamp");
    assert_eq!(verified_at, Some(created_at));

    let new_id = insert_test_user(&pool, "after-verification-migration@example.com").await;
    let new_verified_at: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("select email_verified_at from users where id = $1")
            .bind(new_id)
            .fetch_one(&pool)
            .await
            .expect("new user verified timestamp");
    assert!(new_verified_at.is_none());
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
