use std::collections::HashSet;

use app_backend::{
    features::rbac::{Permission, TemplatePermission},
    product::ProductPermission,
};
use sqlx::PgPool;

#[test]
fn template_and_product_permissions_combine_into_one_unique_catalogue() {
    let mut template_codes: Vec<&str> = TemplatePermission::ALL.iter().map(|p| p.code()).collect();
    template_codes.sort_unstable();
    assert_eq!(template_codes, vec!["monitoring:read", "roles:manage"]);

    let product_codes: Vec<&str> = ProductPermission::ALL.iter().map(|p| p.code()).collect();
    let unique_product_codes: HashSet<&str> = product_codes.iter().copied().collect();
    assert_eq!(
        unique_product_codes.len(),
        product_codes.len(),
        "product permission codes must be unique: {product_codes:?}"
    );

    let combined_codes: Vec<&str> = Permission::ALL.iter().map(|p| p.code()).collect();
    let unique_combined_codes: HashSet<&str> = combined_codes.iter().copied().collect();
    assert_eq!(
        unique_combined_codes.len(),
        combined_codes.len(),
        "combined permission codes must be unique: {combined_codes:?}"
    );
    assert_eq!(
        combined_codes.len(),
        template_codes.len() + product_codes.len()
    );

    for code in template_codes.into_iter().chain(product_codes) {
        assert!(combined_codes.contains(&code), "missing {code}");
        assert!(Permission::from_code(code).is_some(), "unknown {code}");
    }
}

#[sqlx::test]
async fn permission_enum_matches_the_seeded_catalogue(pool: PgPool) {
    let mut enum_codes: Vec<&str> = Permission::ALL.iter().map(|p| p.code()).collect();
    enum_codes.sort_unstable();

    let mut seeded_codes: Vec<String> = sqlx::query_scalar("select code from permissions")
        .fetch_all(&pool)
        .await
        .expect("seeded permissions");
    seeded_codes.sort();

    assert_eq!(seeded_codes, enum_codes);
}
