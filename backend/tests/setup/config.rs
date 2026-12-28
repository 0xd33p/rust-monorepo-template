use std::process::{Command, Output};

fn run_backend(setup_token: Option<&str>) -> Output {
    run_backend_with(setup_token, None)
}

fn run_backend_with(setup_token: Option<&str>, metrics_bind_addr: Option<&str>) -> Output {
    let mut command = Command::new(env!("CARGO_BIN_EXE_notes-backend"));
    command.current_dir(env!("CARGO_MANIFEST_DIR"));
    command.env("DATABASE_URL", "not-a-database-url");
    command.env_remove("SETUP_TOKEN");
    command.env_remove("METRICS_BIND_ADDR");
    if let Some(token) = setup_token {
        command.env("SETUP_TOKEN", token);
    }
    if let Some(addr) = metrics_bind_addr {
        command.env("METRICS_BIND_ADDR", addr);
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

#[test]
fn invalid_metrics_bind_addrs_fail_startup_without_touching_the_database() {
    for addr in [
        "not-an-address",
        "127.0.0.1",
        "127.0.0.1:99999",
        "localhost:9100",
    ] {
        let output = run_backend_with(None, Some(addr));
        assert!(
            !output.status.success(),
            "address {addr} should be rejected"
        );
        let error = stderr(&output);
        assert!(
            error.contains("METRICS_BIND_ADDR is invalid"),
            "stderr was: {error}"
        );
    }
}

#[test]
fn unset_empty_and_valid_metrics_bind_addrs_pass_configuration() {
    for addr in [None, Some(""), Some("127.0.0.1:9100"), Some("127.0.0.1:0")] {
        let output = run_backend_with(None, addr);
        assert!(!output.status.success());
        let error = stderr(&output);
        assert!(error.contains("backend failed"), "stderr was: {error}");
        assert!(
            !error.contains("METRICS_BIND_ADDR is invalid"),
            "stderr was: {error}"
        );
    }
}
