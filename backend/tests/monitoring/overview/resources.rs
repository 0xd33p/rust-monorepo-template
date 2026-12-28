use axum::http::StatusCode;
use notes_backend::{
    db,
    features::monitoring::{Monitoring, ProcessSample},
};
use sqlx::PgPool;

use super::register_admin;
use crate::common;

#[sqlx::test]
async fn overview_reports_process_and_live_pool_telemetry_within_pool_bounds(pool: PgPool) {
    let app = common::setup(pool.clone()).await;
    let admin = register_admin(&app, &pool, "overview-resources@example.com").await;

    let mut tasks = tokio::task::JoinSet::new();
    for _ in 0..8 {
        let app = app.clone();
        let cookie = admin.cookie.clone();
        tasks.spawn(async move {
            common::send(&app, common::notes::list_notes_request(Some(&cookie)))
                .await
                .status
        });
    }
    while let Some(result) = tasks.join_next().await {
        assert_eq!(result.expect("request task"), StatusCode::OK);
    }

    let response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(response.status, StatusCode::OK);
    let body = response.json();

    let process = &body["process"];
    assert!(
        process["cpu_percent"]
            .as_f64()
            .is_some_and(|value| value >= 0.0),
        "process cpu_percent: {process}"
    );
    assert!(
        process["resident_memory_bytes"]
            .as_u64()
            .is_some_and(|value| value > 0),
        "process resident_memory_bytes: {process}"
    );
    assert!(
        process["threads"].as_u64().is_some_and(|value| value >= 1),
        "process threads: {process}"
    );
    assert!(
        process["open_fds"].as_u64().is_some_and(|value| value >= 1),
        "process open_fds: {process}"
    );

    let pool_json = &body["database"]["pool"];
    let size = pool_json["size"].as_u64().expect("pool size");
    let idle = pool_json["idle"].as_u64().expect("pool idle");
    let active = pool_json["active"].as_u64().expect("pool active");
    let max = pool_json["max"].as_u64().expect("pool max");

    assert_eq!(
        max,
        u64::from(pool.options().get_max_connections()),
        "pool max matches configured maximum"
    );
    assert!(size <= max, "pool size {size} exceeds max {max}");
    assert!(idle <= size, "pool idle {idle} exceeds size {size}");
    assert_eq!(active, size - idle, "pool active is size minus idle");
    assert!(active <= max, "pool active {active} exceeds max {max}");
}

#[sqlx::test]
async fn overview_reports_unavailable_process_fields_without_failing(pool: PgPool) {
    let mut state = common::state(pool.clone());
    state.monitoring = Monitoring::with_process_sample(pool.clone(), ProcessSample::default());
    db::run_migrations(&state.pool)
        .await
        .expect("database migrations should run");
    let app = notes_backend::app::router(state);
    let admin = register_admin(&app, &pool, "overview-unavailable@example.com").await;

    let response = common::send(
        &app,
        common::monitoring::overview_request(Some(&admin.cookie)),
    )
    .await;
    assert_eq!(response.status, StatusCode::OK);
    let body = response.json();
    assert_eq!(body["service"]["status"], "ok");
    assert_eq!(body["service"]["database_ready"], true);
    for field in [
        "cpu_percent",
        "resident_memory_bytes",
        "threads",
        "open_fds",
    ] {
        assert!(
            body["process"][field].is_null(),
            "process.{field} should report unavailable: {}",
            body["process"]
        );
    }
    assert!(
        body["database"]["pool"]["max"]
            .as_u64()
            .is_some_and(|value| value > 0),
        "pool telemetry stays available: {}",
        body["database"]
    );
}
