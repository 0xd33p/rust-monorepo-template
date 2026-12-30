import type { ProductSpec } from './spec'

export function notesRemovalMigrationTestSource(
  spec: ProductSpec,
  templateVersion: string,
): string {
  const adminGrants = [
    'monitoring:read',
    spec.permissionCode,
    'roles:manage',
  ].sort()
  const adminGrantLines = adminGrants
    .map((code) => `        "${code}".to_owned(),`)
    .join('\n')
  return `use sqlx::PgPool;
use uuid::Uuid;

#[sqlx::test]
async fn fresh_database_removes_notes_and_keeps_builtin_protection(pool: PgPool) {
    let notes_table: Option<String> =
        sqlx::query_scalar("select to_regclass('public.notes')::text")
            .fetch_one(&pool)
            .await
            .expect("notes table lookup");
    assert!(notes_table.is_none(), "notes table must be removed");

    let codes: Vec<String> = sqlx::query_scalar("select code from permissions order by code")
        .fetch_all(&pool)
        .await
        .expect("permissions");
    assert!(!codes.iter().any(|code| code.starts_with("notes:")));
    assert!(codes.contains(&"${spec.permissionCode}".to_owned()));

    let retired_grants: i64 = sqlx::query_scalar(
        "select count(*) from role_permissions where permission_code like 'notes:%'",
    )
    .fetch_one(&pool)
    .await
    .expect("retired grants");
    assert_eq!(retired_grants, 0);

    for key in ["admin", "member"] {
        let has_${spec.slug}: bool = sqlx::query_scalar(
            r#"
            select exists (
                select 1
                from role_permissions rp
                join roles r on r.id = rp.role_id
                where r.key = $1 and rp.permission_code = '${spec.permissionCode}'
            )
            "#,
        )
        .bind(key)
        .fetch_one(&pool)
        .await
        .expect("${spec.slug} grant");
        assert!(has_${spec.slug}, "{key} should receive ${spec.permissionCode}");

        let rename = sqlx::query("update roles set name = 'Changed' where key = $1")
            .bind(key)
            .execute(&pool)
            .await;
        assert!(rename.is_err(), "{key} role must stay immutable");

        let remove_grant = sqlx::query(
            "delete from role_permissions where role_id = (select id from roles where key = $1)",
        )
        .bind(key)
        .execute(&pool)
        .await;
        assert!(remove_grant.is_err(), "{key} grants must stay protected");
    }

    let denied_member_admin_grant = sqlx::query(
        r#"
        insert into role_permissions (role_id, permission_code)
        select id, 'monitoring:read' from roles where key = 'member'
        "#,
    )
    .execute(&pool)
    .await;
    assert!(denied_member_admin_grant.is_err());
}

#[sqlx::test(migrations = false)]
async fn upgrading_preserves_users_roles_and_unrelated_grants(pool: PgPool) {
    let migrator = sqlx::migrate!("./migrations");
    migrator
        .run_to(${templateVersion}, &pool)
        .await
        .expect("template migrations");

    let user_id: Uuid = sqlx::query_scalar(
        "insert into users (email, password_hash) values ('existing@example.com', 'hash') returning id",
    )
    .fetch_one(&pool)
    .await
    .expect("existing user");
    sqlx::query(
        "insert into user_roles (user_id, role_id) select $1, id from roles where key = 'member'",
    )
    .bind(user_id)
    .execute(&pool)
    .await
    .expect("member role");
    let custom_role_id: Uuid =
        sqlx::query_scalar("insert into roles (name) values ('Existing custom') returning id")
            .fetch_one(&pool)
            .await
            .expect("custom role");
    sqlx::query(
        r#"
        insert into role_permissions (role_id, permission_code)
        values ($1, 'notes:read'), ($1, 'monitoring:read')
        "#,
    )
    .bind(custom_role_id)
    .execute(&pool)
    .await
    .expect("custom grants");
    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(user_id)
        .bind(custom_role_id)
        .execute(&pool)
        .await
        .expect("custom role assignment");
    sqlx::query("insert into notes (owner_id, title, body) values ($1, 'Existing', 'body')")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("existing note");

    migrator.run(&pool).await.expect("product migrations");

    let users: Vec<String> = sqlx::query_scalar("select email from users order by email")
        .fetch_all(&pool)
        .await
        .expect("users");
    assert_eq!(users, vec!["existing@example.com".to_owned()]);

    let assigned_roles: Vec<String> = sqlx::query_scalar(
        r#"
        select coalesce(r.key, r.name)
        from user_roles ur
        join roles r on r.id = ur.role_id
        where ur.user_id = $1
        order by coalesce(r.key, r.name)
        "#,
    )
    .bind(user_id)
    .fetch_all(&pool)
    .await
    .expect("assigned roles");
    assert_eq!(
        assigned_roles,
        vec!["Existing custom".to_owned(), "member".to_owned()]
    );

    let custom_name: String = sqlx::query_scalar("select name from roles where id = $1")
        .bind(custom_role_id)
        .fetch_one(&pool)
        .await
        .expect("custom role");
    assert_eq!(custom_name, "Existing custom");

    let custom_grants: Vec<String> = sqlx::query_scalar(
        "select permission_code from role_permissions where role_id = $1 order by permission_code",
    )
    .bind(custom_role_id)
    .fetch_all(&pool)
    .await
    .expect("custom grants");
    assert_eq!(custom_grants, vec!["monitoring:read".to_owned()]);

    let admin_grants: Vec<String> = sqlx::query_scalar(
        r#"
        select rp.permission_code
        from role_permissions rp
        join roles r on r.id = rp.role_id
        where r.key = 'admin'
        order by rp.permission_code
        "#,
    )
    .fetch_all(&pool)
    .await
    .expect("admin grants");
    let expected_admin_grants = vec![
${adminGrantLines}
    ];
    for expected in &expected_admin_grants {
        assert!(
            admin_grants.contains(expected),
            "admin should receive {expected}"
        );
    }

    let member_grants: Vec<String> = sqlx::query_scalar(
        r#"
        select rp.permission_code
        from role_permissions rp
        join roles r on r.id = rp.role_id
        where r.key = 'member'
        order by rp.permission_code
        "#,
    )
    .fetch_all(&pool)
    .await
    .expect("member grants");
    let expected_member_grants = vec!["${spec.permissionCode}".to_owned()];
    for expected in &expected_member_grants {
        assert!(
            member_grants.contains(expected),
            "member should receive {expected}"
        );
    }

    let notes_table: Option<String> =
        sqlx::query_scalar("select to_regclass('public.notes')::text")
            .fetch_one(&pool)
            .await
            .expect("notes table lookup");
    assert!(notes_table.is_none());

    let retired_grants: i64 = sqlx::query_scalar(
        "select count(*) from role_permissions where permission_code like 'notes:%'",
    )
    .fetch_one(&pool)
    .await
    .expect("retired grants");
    assert_eq!(retired_grants, 0);

    for key in ["admin", "member"] {
        let rename = sqlx::query("update roles set name = 'Changed' where key = $1")
            .bind(key)
            .execute(&pool)
            .await;
        assert!(rename.is_err(), "{key} role must stay immutable");

        let remove_grant = sqlx::query(
            "delete from role_permissions where role_id = (select id from roles where key = $1)",
        )
        .bind(key)
        .execute(&pool)
        .await;
        assert!(remove_grant.is_err(), "{key} grants must stay protected");
    }
}
`
}
