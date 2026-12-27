use std::process::{Command, Output};

fn run_backend(setup_token: Option<&str>) -> Output {
    let mut command = Command::new(env!("CARGO_BIN_EXE_notes-backend"));
    command.current_dir(env!("CARGO_MANIFEST_DIR"));
    command.env("DATABASE_URL", "not-a-database-url");
    command.env_remove("SETUP_TOKEN");
    if let Some(token) = setup_token {
        command.env("SETUP_TOKEN", token);
    }
    command.output().expect("backend process should run")
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

#[test]
fn invalid_setup_tokens_fail_startup_without_leaking_the_value() {
    let too_long = "a".repeat(257);
    let cases = [
        "short-token-123".to_owned(),
        "                ".to_owned(),
        "token with whitespace 123".to_owned(),
        too_long,
    ];

    for token in &cases {
        let output = run_backend(Some(token));
        assert!(
            !output.status.success(),
            "token length {} should be rejected",
            token.len()
        );
        let error = stderr(&output);
        assert!(
            error.contains("SETUP_TOKEN is invalid"),
            "stderr was: {error}"
        );
        assert!(
            !error.contains(token.as_str()),
            "stderr leaked the token: {error}"
        );
    }
}

#[test]
fn valid_and_empty_setup_tokens_pass_configuration() {
    for token in [
        None,
        Some(String::new()),
        Some("a".repeat(16)),
        Some("a".repeat(256)),
    ] {
        let output = run_backend(token.as_deref());
        assert!(!output.status.success());
        let error = stderr(&output);
        assert!(error.contains("backend failed"), "stderr was: {error}");
        assert!(
            !error.contains("SETUP_TOKEN is invalid"),
            "stderr was: {error}"
        );
    }
}
