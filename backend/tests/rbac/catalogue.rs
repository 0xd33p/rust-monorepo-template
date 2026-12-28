use notes_backend::features::rbac::Permission;
use sqlx::PgPool;

use crate::support::permission_catalogue_codes;

#[sqlx::test]
async fn permission_enum_matches_the_seeded_catalogue(pool: PgPool) {
    let mut enum_codes: Vec<&str> = Permission::ALL.iter().map(|p| p.code()).collect();
    enum_codes.sort_unstable();

    let mut seeded_codes: Vec<String> = sqlx::query_scalar("select code from permissions")
        .fetch_all(&pool)
        .await
        .expect("seeded permissions");
    seeded_codes.sort();

    assert_eq!(enum_codes, permission_catalogue_codes());
    assert_eq!(seeded_codes, enum_codes);
}
