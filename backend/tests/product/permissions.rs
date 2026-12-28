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

    assert_eq!(
        member,
        vec!["notes:create", "notes:delete", "notes:read", "notes:update",]
    );
}
