use std::collections::HashSet;

use app_backend::{
    features::monitoring::{DatabaseOperation, TemplateDatabaseOperation},
    product::ProductDatabaseOperation,
};

#[test]
fn template_and_product_operations_combine_into_one_unique_catalogue() {
    let template_codes: Vec<&str> = TemplateDatabaseOperation::ALL
        .iter()
        .map(|operation| operation.as_str())
        .collect();
    let product_codes: Vec<&str> = ProductDatabaseOperation::ALL
        .iter()
        .map(|operation| operation.as_str())
        .collect();
    let combined_codes: Vec<&str> = DatabaseOperation::ALL
        .iter()
        .map(|operation| operation.as_str())
        .collect();

    let unique_combined_codes: HashSet<&str> = combined_codes.iter().copied().collect();
    assert_eq!(
        unique_combined_codes.len(),
        combined_codes.len(),
        "combined operation labels must be unique: {combined_codes:?}"
    );
    assert_eq!(
        combined_codes.len(),
        template_codes.len() + product_codes.len()
    );

    for code in template_codes.into_iter().chain(product_codes) {
        assert!(combined_codes.contains(&code), "missing operation {code}");
        assert!(
            code.starts_with(|character: char| character.is_ascii_lowercase())
                && code.chars().all(|character| character.is_ascii_lowercase()
                    || character.is_ascii_digit()
                    || character == '_'),
            "operation label must be fixed snake_case: {code:?}"
        );
    }
}
