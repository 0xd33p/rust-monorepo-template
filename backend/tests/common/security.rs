use super::TestResponse;

pub const SECURITY_HEADERS: [(&str, &str); 4] = [
    ("x-content-type-options", "nosniff"),
    ("referrer-policy", "no-referrer"),
    ("x-frame-options", "DENY"),
    (
        "content-security-policy",
        "default-src 'none'; frame-ancestors 'none'",
    ),
];

pub fn assert_header(response: &TestResponse, name: &str, expected: &str) {
    let values: Vec<&str> = response
        .headers
        .get_all(name)
        .iter()
        .map(|value| value.to_str().expect("header value"))
        .collect();
    assert_eq!(values, vec![expected], "header {name}");
}

pub fn assert_no_hsts(response: &TestResponse) {
    assert!(
        response.headers.get("strict-transport-security").is_none(),
        "backend must not set Strict-Transport-Security"
    );
}

pub fn assert_security_headers(response: &TestResponse) {
    for (name, expected) in SECURITY_HEADERS {
        assert_header(response, name, expected);
    }
    assert_no_hsts(response);
}
