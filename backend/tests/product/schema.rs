use sqlx::PgPool;
use uuid::Uuid;

#[sqlx::test]
async fn notes_schema_enforces_limits_and_cascades_on_user_deletion(pool: PgPool) {
    let user_id: Uuid =
        sqlx::query_scalar("insert into users (email, password_hash) values ($1, $2) returning id")
            .bind("schema@example.com")
            .bind("hash")
            .fetch_one(&pool)
            .await
            .expect("user");

    let missing_owner =
        sqlx::query("insert into notes (owner_id, title, body) values ($1, 'Title', 'body')")
            .bind(Uuid::new_v4())
            .execute(&pool)
            .await;
    assert!(missing_owner.is_err());

    for (title, body) in [
        ("", "body"),
        ("   ", "body"),
        (" padded ", "body"),
        (&"a".repeat(121), "body"),
        ("Title", &"b".repeat(10_001)),
    ] {
        let invalid = sqlx::query("insert into notes (owner_id, title, body) values ($1, $2, $3)")
            .bind(user_id)
            .bind(title)
            .bind(body)
            .execute(&pool)
            .await;
        assert!(invalid.is_err(), "title={title:?} body_len={}", body.len());
    }

    sqlx::query("insert into notes (owner_id, title, body) values ($1, 'Valid', 'body')")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("valid note");
    sqlx::query("delete from users where id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .expect("delete user");
    let remaining: i64 = sqlx::query_scalar("select count(*) from notes")
        .fetch_one(&pool)
        .await
        .expect("note count");
    assert_eq!(remaining, 0);
}
