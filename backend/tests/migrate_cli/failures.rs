use std::net::TcpListener;

use crate::support::{TempDir, binary, run, run_command, stderr};

#[test]
fn missing_database_url_fails_with_clear_message() {
    let dir = TempDir::new();
    let mut command = binary(dir.path());
    command.env_remove("DATABASE_URL").arg("migrate");

    let output = run_command(command);

    assert_eq!(output.status.code(), Some(1));
    let stderr_text = stderr(&output);
    assert!(
        stderr_text.contains("DATABASE_URL must be set"),
        "stderr was: {stderr_text}"
    );
    assert!(!stderr_text.contains("backend failed"));
}

#[test]
fn blank_database_url_fails_with_clear_message() {
    let output = run("   ", &["migrate"]);

    assert_eq!(output.status.code(), Some(1));
    let stderr_text = stderr(&output);
    assert!(
        stderr_text.contains("DATABASE_URL must be set"),
        "stderr was: {stderr_text}"
    );
    assert!(!stderr_text.contains("backend failed"));
}

#[test]
fn invalid_database_url_fails_with_clear_message_and_no_credentials() {
    for value in [
        "not-a-url",
        "http://starter:super-secret-password@127.0.0.1:5432/starter",
    ] {
        let output = run(value, &["migrate"]);

        assert_eq!(output.status.code(), Some(1));
        let stderr_text = stderr(&output);
        assert!(
            stderr_text.contains("invalid DATABASE_URL"),
            "stderr was: {stderr_text}"
        );
        assert!(!stderr_text.contains("super-secret-password"));
        assert!(!stderr_text.contains("backend failed"));
    }
}

#[test]
fn unreachable_database_url_fails_with_clear_message() {
    let listener = TcpListener::bind("127.0.0.1:0").expect("reserve closed port");
    let port = listener.local_addr().expect("local address").port();
    drop(listener);

    let database_url = format!("postgres://starter:super-secret-password@127.0.0.1:{port}/starter");
    let output = run(&database_url, &["migrate"]);

    assert_eq!(output.status.code(), Some(1));
    let stderr_text = stderr(&output);
    assert!(
        stderr_text.contains("failed to connect to DATABASE_URL"),
        "stderr was: {stderr_text}"
    );
    assert!(!stderr_text.contains("super-secret-password"));
    assert!(!stderr_text.contains("backend failed"));
}

#[test]
fn usage_lists_migrate_alongside_admin_grant() {
    let output = run(
        "postgres://starter:starter@127.0.0.1:5432/starter",
        &["migrate", "extra"],
    );

    assert_eq!(output.status.code(), Some(2));
    let stderr_text = stderr(&output);
    assert!(
        stderr_text.contains("usage: app-backend admin grant <email>"),
        "stderr was: {stderr_text}"
    );
    assert!(
        stderr_text.contains("app-backend migrate"),
        "stderr was: {stderr_text}"
    );
}
