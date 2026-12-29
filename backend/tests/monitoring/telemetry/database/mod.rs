mod catalogue;
mod failures;
mod operations;
mod unverified_cleanup;

use serde_json::Value;

pub(super) fn metric_value(metrics: &str, prefix: &str) -> f64 {
    metrics
        .lines()
        .find_map(|line| line.strip_prefix(prefix)?.trim().parse().ok())
        .unwrap_or_else(|| panic!("missing metric {prefix:?} in:\n{metrics}"))
}

pub(super) fn operation<'a>(body: &'a Value, name: &str) -> &'a Value {
    body["database"]["operations"]
        .as_array()
        .unwrap_or_else(|| panic!("database.operations in {body}"))
        .iter()
        .find(|entry| entry["operation"] == name)
        .unwrap_or_else(|| panic!("operation {name} in {body}"))
}

pub(super) fn assert_operation_entry(entry: &Value) {
    assert!(
        entry["operation"]
            .as_str()
            .is_some_and(|name| !name.is_empty()),
        "operation name: {entry}"
    );
    assert!(
        entry["requests"].as_u64().is_some(),
        "operation requests: {entry}"
    );
    assert!(
        entry["errors"].as_u64().is_some(),
        "operation errors: {entry}"
    );
    for field in ["p50", "p95", "p99"] {
        assert!(
            entry["latency_ms"][field]
                .as_f64()
                .is_some_and(|value| value >= 0.0),
            "operation latency {field}: {entry}"
        );
    }
}
