use std::process::{Command, Output};

fn run_backend_with(metrics_bind_addr: Option<&str>) -> Output {
    let mut command = Command::new(env!("CARGO_BIN_EXE_notes-backend"));
    command.current_dir(env!("CARGO_MANIFEST_DIR"));
    command.env("DATABASE_URL", "not-a-database-url");
    command.env_remove("METRICS_BIND_ADDR");
    if let Some(addr) = metrics_bind_addr {
        command.env("METRICS_BIND_ADDR", addr);
    }
    command.output().expect("backend process should run")
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

#[test]
fn invalid_metrics_bind_addrs_fail_startup_without_touching_the_database() {
    for addr in [
        "not-an-address",
        "127.0.0.1",
        "127.0.0.1:99999",
        "localhost:9100",
    ] {
        let output = run_backend_with(Some(addr));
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
        let output = run_backend_with(addr);
        assert!(!output.status.success());
        let error = stderr(&output);
        assert!(error.contains("backend failed"), "stderr was: {error}");
        assert!(
            !error.contains("METRICS_BIND_ADDR is invalid"),
            "stderr was: {error}"
        );
    }
}
