use app_backend::features::rbac::Permission;
use sqlx::PgPool;
use uuid::Uuid;

use crate::support::{
    MEMBER_DENIED_PERMISSIONS, add_permission, grant_permission, permission_catalogue_codes,
    role_permission_codes,
};

async fn execute(pool: &PgPool, sql: &'static str, key: &str) -> Result<(), sqlx::Error> {
    sqlx::query(sql).bind(key).execute(pool).await.map(|_| ())
}

#[sqlx::test]
async fn builtin_roles_are_immutable_and_undeletable(pool: PgPool) {
    add_permission(&pool, "audit:read", "Read audit").await;
    grant_permission(&pool, "admin", "audit:read")
        .await
        .expect("admin receives every permission");
    grant_permission(&pool, "member", "audit:read")
        .await
        .expect("member receives an ordinary permission");

    for key in ["admin", "member"] {
        assert!(
            execute(
                &pool,
                "update roles set name = 'Renamed' where key = $1",
                key
            )
            .await
            .is_err(),
            "{key} role must not be editable"
        );
        assert!(
            execute(&pool, "delete from roles where key = $1", key)
                .await
                .is_err(),
            "{key} role must not be deletable"
        );
        assert!(
            execute(
                &pool,
                "delete from role_permissions where role_id = (select id from roles where key = $1)",
                key
            )
            .await
            .is_err(),
            "{key} role permissions must not be removable"
        );
    }

    let modify_member_grant = sqlx::query(
        r#"
        update role_permissions
        set permission_code = 'roles:manage'
        where role_id = (select id from roles where key = 'member')
          and permission_code = 'audit:read'
        "#,
    )
    .execute(&pool)
    .await;
    assert!(modify_member_grant.is_err());

    let modify_admin_grant = sqlx::query(
        r#"
        update role_permissions
        set permission_code = 'monitoring:read'
        where role_id = (select id from roles where key = 'admin')
          and permission_code = 'audit:read'
        "#,
    )
    .execute(&pool)
    .await;
    assert!(modify_admin_grant.is_err());
}

#[sqlx::test]
async fn member_accepts_new_ordinary_grants_but_rejects_admin_permissions(pool: PgPool) {
    let before = role_permission_codes(&pool, "member").await;

    add_permission(&pool, "products:read", "Read products").await;
    grant_permission(&pool, "admin", "products:read")
        .await
        .expect("admin receives every permission");
    grant_permission(&pool, "member", "products:read")
        .await
        .expect("member receives an ordinary permission");

    for denied in MEMBER_DENIED_PERMISSIONS {
        assert!(
            grant_permission(&pool, "member", denied).await.is_err(),
            "member must not receive {denied}"
        );
    }

    assert!(
        role_permission_codes(&pool, "admin")
            .await
            .contains(&"products:read".to_owned())
    );
    let mut expected = before;
    expected.push("products:read".to_owned());
    expected.sort();
    assert_eq!(role_permission_codes(&pool, "member").await, expected);
}

#[sqlx::test]
async fn seeded_roles_grant_admin_every_permission_and_member_no_template_admin_permissions(
    pool: PgPool,
) {
    let roles: Vec<(Option<String>, String)> =
        sqlx::query_as("select key, name from roles order by key")
            .fetch_all(&pool)
            .await
            .expect("seeded roles");
    assert_eq!(
        roles,
        vec![
            (Some("admin".to_owned()), "Admin".to_owned()),
            (Some("member".to_owned()), "Member".to_owned()),
        ]
    );

    let admin = role_permission_codes(&pool, "admin").await;
    assert_eq!(admin, permission_catalogue_codes(), "admin");

    let member = role_permission_codes(&pool, "member").await;
    for code in &member {
        assert!(
            Permission::from_code(code).is_some(),
            "member grant {code} is outside the catalogue"
        );
        assert!(
            !MEMBER_DENIED_PERMISSIONS.contains(&code.as_str()),
            "member must not hold {code}"
        );
    }
}

#[sqlx::test]
async fn role_names_have_1_to_64_characters_and_are_unique_case_insensitively(pool: PgPool) {
    sqlx::query("insert into roles (name) values ('Custom')")
        .execute(&pool)
        .await
        .expect("custom role");

    for invalid in ["   ", &"a".repeat(65), " custom ", "CUSTOM"] {
        let result = sqlx::query("insert into roles (name) values ($1)")
            .bind(invalid)
            .execute(&pool)
            .await;
        assert!(result.is_err(), "name {invalid:?} should be rejected");
    }

    sqlx::query("insert into roles (name) values ($1)")
        .bind("a".repeat(64))
        .execute(&pool)
        .await
        .expect("64-character role name");
}

#[sqlx::test]
async fn role_permissions_and_user_roles_enforce_foreign_keys_and_cascades(pool: PgPool) {
    let custom_role: Uuid =
        sqlx::query_scalar("insert into roles (name) values ('Custom') returning id")
            .fetch_one(&pool)
            .await
            .expect("custom role");
    sqlx::query("update roles set name = 'Renamed custom' where id = $1")
        .bind(custom_role)
        .execute(&pool)
        .await
        .expect("custom roles stay editable");

    let unknown_permission = sqlx::query(
        "insert into role_permissions (role_id, permission_code) values ($1, 'missing:code')",
    )
    .bind(custom_role)
    .execute(&pool)
    .await;
    assert!(unknown_permission.is_err());

    sqlx::query(
        "insert into role_permissions (role_id, permission_code) values ($1, 'monitoring:read')",
    )
    .bind(custom_role)
    .execute(&pool)
    .await
    .expect("grant custom role");

    let delete_permission = sqlx::query("delete from permissions where code = 'monitoring:read'")
        .execute(&pool)
        .await;
    assert!(delete_permission.is_err());

    let user_id: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("schema-rbac@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("user");

    sqlx::query("insert into user_roles (user_id, role_id) values ($1, $2)")
        .bind(user_id)
        .bind(custom_role)
        .execute(&pool)
        .await
        .expect("assign custom role");

    let delete_assigned_role = sqlx::query("delete from roles where id = $1")
        .bind(custom_role)
        .execute(&pool)
        .await;
    assert!(delete_assigned_role.is_err());

    sqlx::query("delete from users where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("delete user");
    let assignments: i64 = sqlx::query_scalar("select count(*) from user_roles where user_id = $1")
        .bind(user_id)
        .fetch_one(&pool)
        .await
        .expect("assignment count");
    assert_eq!(assignments, 0);

    sqlx::query("delete from roles where id = $1")
        .bind(custom_role)
        .execute(&pool)
        .await
        .expect("delete unassigned custom role");
    let grants: i64 =
        sqlx::query_scalar("select count(*) from role_permissions where role_id = $1")
            .bind(custom_role)
            .fetch_one(&pool)
            .await
            .expect("grant count");
    assert_eq!(grants, 0);

    let role_index: i64 = sqlx::query_scalar(
        "select count(*) from pg_indexes where schemaname = current_schema() and indexname = 'user_roles_role_id_idx'",
    )
    .fetch_one(&pool)
    .await
    .expect("role index count");
    assert_eq!(role_index, 1);
}
