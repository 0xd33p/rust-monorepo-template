use sqlx::{
    PgPool, SqlSafeStr,
    migrate::{Migration, MigrationType, Migrator},
};

const PRE_LATE_TEMPLATE_VERSION: i64 = 20261228000001;
const LATE_TEMPLATE_VERSION: i64 = 20261228161523;
const PRODUCT_MIGRATION_VERSION: i64 = 20261229000000;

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
