use sqlx::PgPool;
use uuid::Uuid;

use crate::support::{member_permission_codes, permission_catalogue_codes, role_permission_codes};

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

#[sqlx::test(migrations = false)]
async fn monitoring_read_migration_grants_only_builtin_admin(pool: PgPool) {
    let migrator = sqlx::migrate!("./migrations");
    migrator
        .run_to(20261227000005, &pool)
        .await
        .expect("pre-monitoring migrations");

    let custom_role_id: Uuid =
        sqlx::query_scalar("insert into roles (name) values ('Legacy custom') returning id")
            .fetch_one(&pool)
            .await
            .expect("legacy custom role");
    sqlx::query(
        "insert into role_permissions (role_id, permission_code) values ($1, 'notes:read')",
    )
    .bind(custom_role_id)
    .execute(&pool)
    .await
    .expect("legacy custom grant");

    migrator.run(&pool).await.expect("monitoring migration");

    for (role, expected) in [
        ("admin", permission_catalogue_codes()),
        ("member", member_permission_codes()),
    ] {
        let granted = role_permission_codes(&pool, role).await;
        assert_eq!(granted, expected, "{role}");
    }

    let custom_grants: Vec<String> = sqlx::query_scalar(
        "select permission_code from role_permissions where role_id = $1 order by permission_code",
    )
    .bind(custom_role_id)
    .fetch_all(&pool)
    .await
    .expect("custom role permissions");
    assert_eq!(custom_grants, vec!["notes:read".to_owned()]);
}
