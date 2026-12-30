import { upgradeMigrationTestSource } from './migration-upgrade-test'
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
  return `use app_backend::product::ProductPermission;
use sqlx::PgPool;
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

${upgradeMigrationTestSource(spec, templateVersion, adminGrantLines)}`
}
