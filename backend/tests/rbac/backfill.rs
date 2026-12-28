use sqlx::PgPool;
use uuid::Uuid;

use crate::support::{
    MEMBER_DENIED_PERMISSIONS, add_permission, grant_permission, member_permission_codes,
    permission_catalogue_codes, role_permission_codes,
};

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
async fn member_grant_migration_preserves_existing_users_and_grants(pool: PgPool) {
    let migrator = sqlx::migrate!("./migrations");
    migrator
        .run_to(20261228000001, &pool)
        .await
        .expect("pre-member-grant migrations");

    let member_user_id: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("member-upgrade@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("member user");
    sqlx::query(
        r#"
        insert into user_roles (user_id, role_id)
        select $1, id from roles where key = 'member'
        "#,
    )
    .bind(member_user_id)
    .execute(&pool)
    .await
    .expect("assign member role");

    let custom_role_id: Uuid =
        sqlx::query_scalar("insert into roles (name) values ('Legacy custom') returning id")
            .fetch_one(&pool)
            .await
            .expect("custom role");
    sqlx::query(
        "insert into role_permissions (role_id, permission_code) values ($1, 'monitoring:read')",
    )
    .bind(custom_role_id)
    .execute(&pool)
    .await
    .expect("custom grant");
    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(member_user_id)
        .bind(custom_role_id)
        .execute(&pool)
        .await
        .expect("assign custom role");

    migrator.run(&pool).await.expect("member grant migration");

    let users: Vec<String> = sqlx::query_scalar("select email from users order by email")
        .fetch_all(&pool)
        .await
        .expect("users");
    assert_eq!(users, vec!["member-upgrade@example.com".to_owned()]);
    let assigned_roles: Vec<String> = sqlx::query_scalar(
        r#"
        select coalesce(r.key, r.name)
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1
        order by coalesce(r.key, r.name)
        "#,
    )
    .bind(member_user_id)
    .fetch_all(&pool)
    .await
    .expect("assigned roles");
    assert_eq!(
        assigned_roles,
        vec!["Legacy custom".to_owned(), "member".to_owned()]
    );

    let admin_expected: Vec<String> = permission_catalogue_codes()
        .into_iter()
        .map(str::to_owned)
        .collect();
    let member_expected = member_permission_codes(&pool).await;
    for (role, expected) in [("admin", admin_expected), ("member", member_expected)] {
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
    assert_eq!(custom_grants, vec!["monitoring:read".to_owned()]);

    add_permission(&pool, "products:read", "Read products").await;
    grant_permission(&pool, "member", "products:read")
        .await
        .expect("member receives an ordinary permission after upgrade");
    for denied in MEMBER_DENIED_PERMISSIONS {
        assert!(
            grant_permission(&pool, "member", denied).await.is_err(),
            "member must not receive {denied}"
        );
    }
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
        "insert into role_permissions (role_id, permission_code) values ($1, 'roles:manage')",
    )
    .bind(custom_role_id)
    .execute(&pool)
    .await
    .expect("legacy custom grant");

    migrator.run(&pool).await.expect("monitoring migration");

    let admin_expected: Vec<String> = permission_catalogue_codes()
        .into_iter()
        .map(str::to_owned)
        .collect();
    let member_expected = member_permission_codes(&pool).await;
    for (role, expected) in [("admin", admin_expected), ("member", member_expected)] {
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
    assert_eq!(custom_grants, vec!["roles:manage".to_owned()]);
}
