use sqlx::PgPool;
use uuid::Uuid;

#[sqlx::test(migrations = false)]
async fn rbac_migration_backfills_existing_users_into_member(pool: PgPool) {
    let migrator = sqlx::migrate!("./migrations");
    migrator
        .run_to(20261227000003, &pool)
        .await
        .expect("pre-rbac migrations");

    let user_id: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("legacy@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("legacy user");

    migrator.run(&pool).await.expect("rbac migration");

    let roles: Vec<String> = sqlx::query_scalar(
        r#"
        select r.key
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1 and r.key is not null
        order by r.key
        "#,
    )
    .bind(user_id)
    .fetch_all(&pool)
    .await
    .expect("assigned roles");

    assert_eq!(roles, vec!["member".to_owned()]);
}
