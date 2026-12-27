use notes_backend::features::auth::password::{PasswordProblem, validate};

#[test]
fn rejects_lengths_outside_15_to_128_unicode_characters() {
    assert_eq!(validate(&"é".repeat(14)), Err(PasswordProblem::Short));
    assert!(validate(&"é".repeat(15)).is_ok());
    assert!(validate(&"n".repeat(128)).is_ok());
    assert_eq!(validate(&"n".repeat(129)), Err(PasswordProblem::Long));
}

#[test]
fn allows_spaces_and_all_characters_without_composition_rules() {
    assert!(validate("  spaced pass  ").is_ok());
    assert!(validate("abcdefghijklmno").is_ok());
    assert!(validate(&" ".repeat(15)).is_ok());
    assert!(validate("!@#$%^&*()_+-=~").is_ok());
}

#[test]
fn rejects_blocklisted_passwords_case_insensitively() {
    assert_eq!(validate("passwordpassword"), Err(PasswordProblem::Common));
    assert_eq!(validate("PasswordPassword"), Err(PasswordProblem::Common));
    assert_eq!(validate("1234567890qweasd"), Err(PasswordProblem::Common));
}
