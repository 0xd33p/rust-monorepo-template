use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

#[sqlx::test]
async fn fresh_database_starts_with_pending_singleton_setup_state(pool: PgPool) {
    let rows: Vec<(bool, Option<DateTime<Utc>>, Option<Uuid>)> =
        sqlx::query_as("select singleton, completed_at, owner_user_id from instance_setup")
            .fetch_all(&pool)
            .await
            .expect("setup rows");

    assert_eq!(rows, vec![(true, None, None)]);
}

#[sqlx::test]
async fn setup_state_enforces_singleton_pair_and_owner_delete_restriction(pool: PgPool) {
    let user_id: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("owner-restrict@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("user");

    let completed_without_owner = sqlx::query("update instance_setup set completed_at = now()")
        .execute(&pool)
        .await;
    assert!(completed_without_owner.is_err());

    let owner_without_completed = sqlx::query("update instance_setup set owner_user_id = $1")
        .bind(user_id)
        .execute(&pool)
        .await;
    assert!(owner_without_completed.is_err());

    sqlx::query("update instance_setup set completed_at = now(), owner_user_id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("valid completed setup");

    let delete_owner = sqlx::query("delete from users where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await;
    assert!(delete_owner.is_err());

    let duplicate_singleton = sqlx::query("insert into instance_setup (singleton) values (true)")
        .execute(&pool)
        .await;
    assert!(duplicate_singleton.is_err());

    let false_singleton = sqlx::query("insert into instance_setup (singleton) values (false)")
        .execute(&pool)
        .await;
    assert!(false_singleton.is_err());
}

#[sqlx::test(migrations = false)]
async fn upgrade_with_existing_admin_completes_setup_with_earliest_admin(pool: PgPool) {
    let migrator = sqlx::migrate!("./migrations");
    migrator
        .run_to(20261227000004, &pool)
        .await
        .expect("pre-setup migrations");

    let early_admin: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("early-admin@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("early admin");
    let late_admin: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("late-admin@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("late admin");
    let admin_role: Uuid = sqlx::query_scalar("select id from roles where key = 'admin'")
        .fetch_one(&pool)
        .await
        .expect("admin role");

    sqlx::query(
        r#"
        insert into user_roles (user_id, role_id, assigned_at) values
            ($1, $3, now() - interval '2 days'),
            ($2, $3, now() - interval '1 day')
        "#,
    )
    .bind(early_admin)
    .bind(late_admin)
    .bind(admin_role)
    .execute(&pool)
    .await
    .expect("admin assignments");

    migrator.run(&pool).await.expect("setup migration");

    let (completed_at, owner_user_id): (Option<DateTime<Utc>>, Option<Uuid>) = sqlx::query_as(
        "select completed_at, owner_user_id from instance_setup where singleton = true",
    )
    .fetch_one(&pool)
    .await
    .expect("setup state");

    assert!(completed_at.is_some());
    assert_eq!(owner_user_id, Some(early_admin));
}
