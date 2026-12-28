use axum::http::StatusCode;
use notes_backend::features::monitoring::{Monitoring, ProcessSample, metrics_router};
use sqlx::PgPool;

use crate::common;

fn metric_value(metrics: &str, prefix: &str) -> f64 {
    metrics
        .lines()
        .find_map(|line| line.strip_prefix(prefix)?.trim().parse().ok())
        .unwrap_or_else(|| panic!("missing metric {prefix:?} in:\n{metrics}"))
}

#[sqlx::test]
async fn metrics_expose_process_and_database_pool_telemetry(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool.clone()).await;

    let response = common::send(&app, common::me_request(None)).await;
    assert_eq!(response.status, StatusCode::UNAUTHORIZED);

    let metrics = String::from_utf8(monitoring.render().expect("metrics should encode"))
        .expect("metrics are UTF-8");
    for expected in [
        "process_cpu_usage_ratio ",
        "process_resident_memory_bytes ",
        "process_threads ",
        "process_open_fds ",
        "database_pool_connections{state=\"size\"}",
        "database_pool_connections{state=\"idle\"}",
        "database_pool_connections{state=\"active\"}",
        "database_pool_connections{state=\"max\"}",
    ] {
        assert!(
            metrics.contains(expected),
            "missing {expected:?} in:\n{metrics}"
        );
    }
    assert!(metric_value(&metrics, "process_cpu_usage_ratio ") >= 0.0);
    assert!(metric_value(&metrics, "process_resident_memory_bytes ") > 0.0);
    assert!(metric_value(&metrics, "process_threads ") >= 1.0);
    assert!(metric_value(&metrics, "process_open_fds ") >= 1.0);

    let size = metric_value(&metrics, "database_pool_connections{state=\"size\"} ");
    let idle = metric_value(&metrics, "database_pool_connections{state=\"idle\"} ");
    let active = metric_value(&metrics, "database_pool_connections{state=\"active\"} ");
    let max = metric_value(&metrics, "database_pool_connections{state=\"max\"} ");
    assert_eq!(max as u64, u64::from(pool.options().get_max_connections()));
    assert!(size <= max);
    assert!(idle <= size);
    assert_eq!(active, size - idle);
}

#[sqlx::test]
async fn unavailable_process_fields_are_omitted_from_metrics(pool: PgPool) {
    let app = metrics_router(Monitoring::with_process_sample(
        pool,
        ProcessSample::default(),
    ));

    let response = common::send(&app, common::get("/metrics")).await;
    assert_eq!(response.status, StatusCode::OK);
    let body = response.text();
    for field in [
        "process_cpu_usage_ratio",
        "process_resident_memory_bytes",
        "process_threads",
        "process_open_fds",
    ] {
        assert!(
            !body.contains(field),
            "unavailable metric {field:?} leaked into:\n{body}"
        );
    }
    assert!(
        body.contains("database_pool_connections{state=\"max\"}"),
        "pool telemetry should remain available:\n{body}"
    );
}
