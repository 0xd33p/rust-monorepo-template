use std::time::Duration;

use axum::http::StatusCode;
use notes_backend::{
    background::{BackgroundTasks, spawn_monitoring_sampler},
    features::monitoring::{HistoryConfig, Monitoring},
};
use sqlx::PgPool;

use super::super::register_admin;
use super::app_with_monitoring;
use crate::common;

#[sqlx::test]
async fn background_sampler_records_bounded_samples_and_stops_on_abort(pool: PgPool) {
    let monitoring = Monitoring::with_history(
        pool.clone(),
        HistoryConfig::new()
            .with_interval(Duration::from_millis(10))
            .with_capacity(3),
    );
    let app = app_with_monitoring(pool.clone(), monitoring.clone()).await;
    let admin = register_admin(&app, &pool, "history-sampler@example.com").await;

    let mut tasks = BackgroundTasks::new();
    spawn_monitoring_sampler(&mut tasks, monitoring);

    let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
    let mut series_len = 0;
    while tokio::time::Instant::now() < deadline {
        let response = common::send(
            &app,
            common::monitoring::overview_request(Some(&admin.cookie)),
        )
        .await;
        assert_eq!(response.status, StatusCode::OK);
        let body = response.json();
        series_len = body["series"].as_array().expect("series").len();
        if series_len == 3 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert_eq!(series_len, 3, "sampler should fill the bounded history");

    tokio::time::sleep(Duration::from_millis(60)).await;
    let bounded = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await
    .json();
    assert_eq!(
        bounded["series"].as_array().expect("series").len(),
        3,
        "history never exceeds capacity"
    );

    tokio::time::timeout(Duration::from_secs(1), tasks.abort_all())
        .await
        .expect("sampler stops promptly");
    let before = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await
    .json();
    tokio::time::sleep(Duration::from_millis(60)).await;
    let after = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await
    .json();
    assert_eq!(
        after["series"], before["series"],
        "sampler stops after abort"
    );
}
