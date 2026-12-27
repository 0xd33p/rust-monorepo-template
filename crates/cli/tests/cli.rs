use std::process::Command;

#[test]
fn prints_greeting_for_name() {
    let output = Command::new(env!("CARGO_BIN_EXE_template-cli"))
        .arg("Ferris")
        .output()
        .expect("binary should run");

    assert!(output.status.success());
    assert_eq!(String::from_utf8_lossy(&output.stdout), "Hello, Ferris!\n");
}

#[test]
fn rejects_extra_arguments() {
    let output = Command::new(env!("CARGO_BIN_EXE_template-cli"))
        .args(["a", "b"])
        .output()
        .expect("binary should run");

    assert_eq!(output.status.code(), Some(2));
    assert_eq!(
        String::from_utf8_lossy(&output.stderr),
        "usage: template-cli [name]\n"
    );
}
