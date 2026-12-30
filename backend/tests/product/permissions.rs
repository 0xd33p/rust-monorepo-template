use app_backend::product::ProductPermission;
use sqlx::PgPool;

#[sqlx::test]
async fn seeded_member_role_grants_the_notes_permissions(pool: PgPool) {
    let member: Vec<String> = sqlx::query_scalar(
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
    .expect("member permissions");

    for permission in ["notes:create", "notes:delete", "notes:read", "notes:update"] {
        assert!(
            member.contains(&permission.to_owned()),
            "member should receive {permission}"
        );
    }
    let product_codes: Vec<&str> = ProductPermission::ALL.iter().map(|p| p.code()).collect();
    for code in &member {
        assert!(
            product_codes.contains(&code.as_str()),
            "member grant {code} is outside product permissions"
        );
    }
}
