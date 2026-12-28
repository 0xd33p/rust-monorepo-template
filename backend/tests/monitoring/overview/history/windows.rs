use std::sync::Arc;

use axum::http::StatusCode;
use chrono::{TimeZone, Utc};
use notes_backend::features::monitoring::{HistoryConfig, ManualClock, Monitoring, ProcessSample};
use sqlx::PgPool;

use super::super::{assert_error, register_admin};
use super::app_with_monitoring;
use crate::common;

#[sqlx::test]
async fn overview_supports_windows_and_validates_window_query(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "history-window@example.com").await;

    let default_response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(default_response.status, StatusCode::OK);
    let body = default_response.json();
    assert_eq!(body["window"], "5m");
    assert!(body["series"].as_array().is_some_and(Vec::is_empty));
    let kpis = &body["window_kpis"];
    assert_eq!(kpis["request_rate"], 0.0);
    for field in ["p50", "p95", "p99"] {
        assert!(
            kpis["latency_ms"][field]
                .as_f64()
                .is_some_and(|value| value >= 0.0),
            "window_kpis.latency_ms.{field}"
        );
    }
    for field in ["rate_5xx", "count_429"] {
        assert!(
            kpis[field].as_f64().is_some_and(|value| value >= 0.0),
            "window_kpis.{field}"
        );
    }
    assert!(
        kpis["in_flight_requests"]
            .as_f64()
            .is_some_and(|value| value >= 0.0)
    );

    for window in ["5m", "15m", "1h"] {
        let response = common::send(
            &app,
            common::monitoring::overview_request_with_query(
                Some(&admin.cookie),
                Some(&format!("window={window}")),
            ),
        )
        .await;
        assert_eq!(response.status, StatusCode::OK);
        assert_eq!(response.json()["window"], window);
    }

    for query in [
        "window=invalid",
        "window=",
        "window=2h",
        "window=5M",
        "window=1d",
        "window=5m&window=15m",
    ] {
        let response = common::send(
            &app,
            common::monitoring::overview_request_with_query(Some(&admin.cookie), Some(query)),
        )
        .await;
        assert_error(
            &response,
            StatusCode::UNPROCESSABLE_ENTITY,
            "validation_error",
        );
        assert_eq!(
            response.json()["error"]["field"],
            "window",
            "invalid window query {query:?}"
        );
    }
}

#[sqlx::test]
async fn injected_clock_records_bounded_history_and_filters_windows(pool: PgPool) {
    let start = Utc
        .with_ymd_and_hms(2026, 1, 1, 0, 0, 0)
        .single()
        .expect("valid timestamp");
    let clock = Arc::new(ManualClock::new(start));
    let process_sample = ProcessSample {
        cpu_ratio: Some(0.25),
        resident_memory_bytes: Some(128 * 1024 * 1024),
        threads: Some(4),
        open_fds: Some(12),
    };
    let monitoring = Monitoring::with_history_and_process_sample(
        pool.clone(),
        HistoryConfig::new()
            .with_capacity(3)
            .with_clock(clock.clone()),
        process_sample,
    );
    let app = app_with_monitoring(pool.clone(), monitoring.clone()).await;
    let admin = register_admin(&app, &pool, "history-clock@example.com").await;

    monitoring.record_sample();

    let me = common::send(&app, common::me_request(Some(&admin.cookie))).await;
    assert_eq!(me.status, StatusCode::OK);
    clock.advance(chrono::Duration::minutes(6));
    monitoring.record_sample();

    let notes = common::send(&app, common::notes::list_notes_request(Some(&admin.cookie))).await;
    assert_eq!(notes.status, StatusCode::OK);
    clock.advance(chrono::Duration::minutes(6));
    monitoring.record_sample();

    for _ in 0..2 {
        let me = common::send(&app, common::me_request(Some(&admin.cookie))).await;
        assert_eq!(me.status, StatusCode::OK);
    }
    clock.advance(chrono::Duration::minutes(6));
    monitoring.record_sample();

    let short = common::send(
        &app,
        common::monitoring::overview_request_with_query(Some(&admin.cookie), Some("window=5m")),
    )
    .await;
    assert_eq!(short.status, StatusCode::OK);
    let short_body = short.json();
    let short_series = short_body["series"].as_array().expect("5m series");
    assert_eq!(short_series.len(), 1);
    assert_eq!(short_series[0]["timestamp"], "2026-01-01T00:18:00.000Z");
    let latency = &short_series[0]["latency_ms"];
    let p50 = latency["p50"].as_f64().expect("p50");
    let p95 = latency["p95"].as_f64().expect("p95");
    let p99 = latency["p99"].as_f64().expect("p99");
    assert!(0.0 <= p50 && p50 <= p95 && p95 <= p99, "latency order");
    assert_eq!(short_series[0]["cpu_percent"], 25.0);
    assert_eq!(short_series[0]["resident_memory_bytes"], 128 * 1024 * 1024);
    assert!(
        short_series[0]["pool_utilization"]
            .as_f64()
            .is_some_and(|value| (0.0..=1.0).contains(&value))
    );

    let medium = common::send(
        &app,
        common::monitoring::overview_request_with_query(Some(&admin.cookie), Some("window=15m")),
    )
    .await;
    assert_eq!(medium.status, StatusCode::OK);
    let medium_body = medium.json();
    let medium_series = medium_body["series"].as_array().expect("15m series");
    assert_eq!(medium_series.len(), 3);
    assert_eq!(medium_series[0]["timestamp"], "2026-01-01T00:06:00.000Z");
    assert_eq!(medium_series[1]["timestamp"], "2026-01-01T00:12:00.000Z");
    assert_eq!(medium_series[2]["timestamp"], "2026-01-01T00:18:00.000Z");

    let long = common::send(
        &app,
        common::monitoring::overview_request_with_query(Some(&admin.cookie), Some("window=1h")),
    )
    .await;
    assert_eq!(long.status, StatusCode::OK);
    let long_body = long.json();
    assert_eq!(
        long_body["series"].as_array().expect("1h series").len(),
        3,
        "history stays bounded by capacity"
    );

    let rate_5m = short_body["window_kpis"]["request_rate"]
        .as_f64()
        .expect("5m request rate");
    let rate_15m = medium_body["window_kpis"]["request_rate"]
        .as_f64()
        .expect("15m request rate");
    let rate_1h = long_body["window_kpis"]["request_rate"]
        .as_f64()
        .expect("1h request rate");
    assert!((rate_5m - 0.007).abs() < 1e-9, "5m rate {rate_5m}");
    assert!((rate_15m - 0.004).abs() < 1e-9, "15m rate {rate_15m}");
    assert!((rate_1h - 0.001).abs() < 1e-9, "1h rate {rate_1h}");
    assert_eq!(short_body["window_kpis"]["count_429"], 0);
    assert_eq!(medium_body["window_kpis"]["count_429"], 0);
    assert_eq!(long_body["window_kpis"]["count_429"], 0);
}
