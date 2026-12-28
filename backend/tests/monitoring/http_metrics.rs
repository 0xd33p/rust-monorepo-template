use axum::{Router, http::StatusCode, middleware, routing::get};
use notes_backend::features::monitoring::{Monitoring, metrics_router, record_request};
use sqlx::PgPool;
use uuid::Uuid;

use crate::common;

fn render_text(monitoring: &Monitoring) -> String {
    String::from_utf8(monitoring.render().expect("metrics should encode"))
        .expect("metrics are UTF-8")
}

#[sqlx::test]
async fn records_request_totals_durations_and_in_flight_by_route_template(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool).await;

    let anonymous = common::send(&app, common::me_request(None)).await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);

    let registered = common::send(
        &app,
        common::register_request("metrics@example.com", common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();

    let missing_note = Uuid::new_v4();
    let deleted = common::send(
        &app,
        common::notes::delete_note_request(Some(&cookie), &missing_note.to_string()),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NOT_FOUND);

    let metrics = render_text(&monitoring);

    for expected in [
        "http_requests_total{method=\"GET\",route=\"/api/auth/me\",status=\"401\"} 1",
        "http_requests_total{method=\"POST\",route=\"/api/auth/register\",status=\"201\"} 1",
        "http_requests_total{method=\"DELETE\",route=\"/api/notes/{id}\",status=\"404\"} 1",
        "http_request_duration_seconds_count{method=\"GET\",route=\"/api/auth/me\",status=\"401\"} 1",
        "http_request_duration_seconds_bucket{method=\"GET\",route=\"/api/auth/me\",status=\"401\",le=\"+Inf\"} 1",
        "http_requests_in_flight{method=\"GET\",route=\"/api/auth/me\"} 0",
        "http_requests_in_flight{method=\"POST\",route=\"/api/auth/register\"} 0",
        "http_requests_in_flight{method=\"DELETE\",route=\"/api/notes/{id}\"} 0",
    ] {
        assert!(
            metrics.contains(expected),
            "missing {expected:?} in:\n{metrics}"
        );
    }
    assert!(
        !metrics.contains(&missing_note.to_string()),
        "raw note id leaked into metrics:\n{metrics}"
    );
    assert!(
        metrics.contains("http_request_duration_seconds_bucket{"),
        "metrics:\n{metrics}"
    );
}

#[sqlx::test]
async fn health_readiness_and_metrics_requests_are_excluded_from_http_metrics(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool).await;

    assert_eq!(
        common::send(&app, common::get("/api/health")).await.status,
        StatusCode::OK
    );
    assert_eq!(
        common::send(&app, common::get("/api/ready")).await.status,
        StatusCode::OK
    );
    assert_eq!(
        common::send(&app, common::get("/metrics")).await.status,
        StatusCode::NOT_FOUND
    );

    let metrics = render_text(&monitoring);
    for excluded in [
        "/api/health",
        "/api/ready",
        "route=\"/metrics\"",
        "http_requests_total",
        "http_request_duration_seconds",
        "http_requests_in_flight",
    ] {
        assert!(
            !metrics.contains(excluded),
            "found excluded value {excluded:?} in:\n{metrics}"
        );
    }
}

#[tokio::test]
async fn monitoring_route_templates_are_excluded_from_http_metrics() {
    let monitoring = Monitoring::new();
    let app = Router::new()
        .route("/api/monitoring", get(|| async { "ok" }))
        .route("/api/monitoring/overview", get(|| async { "ok" }))
        .route("/api/notes", get(|| async { "ok" }))
        .layer(middleware::from_fn_with_state(
            monitoring.clone(),
            record_request,
        ));

    for path in ["/api/monitoring", "/api/monitoring/overview", "/api/notes"] {
        let response = common::send(&app, common::get(path)).await;
        assert_eq!(response.status, StatusCode::OK);
    }
    let unmatched_monitoring = common::send(&app, common::get("/api/monitoring/missing")).await;
    assert_eq!(unmatched_monitoring.status, StatusCode::NOT_FOUND);

    let metrics = render_text(&monitoring);
    assert!(
        !metrics.contains("/api/monitoring"),
        "monitoring route leaked into metrics:\n{metrics}"
    );
    assert!(
        !metrics.contains("route=\"unmatched\""),
        "unmatched monitoring path leaked into metrics:\n{metrics}"
    );
    assert!(
        metrics
            .contains("http_requests_total{method=\"GET\",route=\"/api/notes\",status=\"200\"} 1"),
        "metrics:\n{metrics}"
    );
}

#[sqlx::test]
async fn unmatched_paths_collapse_to_a_fixed_label_without_raw_paths_or_queries(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool).await;

    for path in [
        "/api/does-not-exist?email=secret@example.com",
        "/secret/path/raw-note-title?token=query-secret",
    ] {
        let response = common::send(&app, common::get(path)).await;
        assert_eq!(response.status, StatusCode::NOT_FOUND);
    }

    let metrics = render_text(&monitoring);
    assert!(
        metrics
            .contains("http_requests_total{method=\"GET\",route=\"unmatched\",status=\"404\"} 2"),
        "metrics:\n{metrics}"
    );
    for leaked in [
        "does-not-exist",
        "secret@example.com",
        "email=",
        "raw-note-title",
        "query-secret",
        "/secret/path",
    ] {
        assert!(
            !metrics.contains(leaked),
            "raw unmatched detail {leaked:?} leaked into:\n{metrics}"
        );
    }
}

#[sqlx::test]
async fn metrics_are_isolated_per_application_instance(pool: PgPool) {
    let (app_a, monitoring_a) = common::setup_with_monitoring(pool.clone()).await;
    let (_, monitoring_b) = common::setup_with_monitoring(pool).await;

    let response = common::send(&app_a, common::me_request(None)).await;
    assert_eq!(response.status, StatusCode::UNAUTHORIZED);

    let metrics_a = render_text(&monitoring_a);
    let metrics_b = render_text(&monitoring_b);
    assert!(
        metrics_a.contains(
            "http_requests_total{method=\"GET\",route=\"/api/auth/me\",status=\"401\"} 1"
        ),
        "metrics:\n{metrics_a}"
    );
    assert!(
        !metrics_b.contains("http_requests_total"),
        "second instance leaked metrics:\n{metrics_b}"
    );

    let exposed_b = metrics_router(monitoring_b);
    let response = common::send(&exposed_b, common::get("/metrics")).await;
    assert_eq!(response.status, StatusCode::OK);
    assert!(!response.text().contains("http_requests_total"));
}

#[sqlx::test]
async fn metrics_omit_credentials_sessions_queries_and_note_content(pool: PgPool) {
    let (app, monitoring) = common::setup_with_monitoring(pool).await;
    let email = "secret-metrics-user@example.com";
    let password = "Metrics Password 2026!";
    let title = "Private note title 7f3c";
    let body = "Private note body 8a11";

    let registered = common::send(&app, common::register_request(email, password)).await;
    assert_eq!(registered.status, StatusCode::CREATED);
    let session_cookie = registered.session_set_cookie();
    let cookie = registered.session_cookie_pair();
    let session_id = cookie
        .strip_prefix("session=")
        .expect("session cookie value")
        .to_owned();

    let created = common::send(
        &app,
        common::notes::create_note_request(Some(&cookie), common::notes::note_payload(title, body)),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let note_id = created.json()["id"].as_str().expect("note id").to_owned();

    let listed = common::send(&app, common::notes::list_notes_request(Some(&cookie))).await;
    assert_eq!(listed.status, StatusCode::OK);
    let deleted = common::send(
        &app,
        common::notes::delete_note_request(Some(&cookie), &note_id),
    )
    .await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT);

    let query = common::send(&app, common::get("/api/auth/me?token=query-secret")).await;
    assert_eq!(query.status, StatusCode::UNAUTHORIZED);

    let metrics = render_text(&monitoring);
    for secret in [
        email,
        password,
        title,
        body,
        note_id.as_str(),
        cookie.as_str(),
        session_cookie.as_str(),
        session_id.as_str(),
        "query-secret",
        "token=",
    ] {
        assert!(
            !metrics.contains(secret),
            "sensitive value {secret:?} leaked into metrics:\n{metrics}"
        );
    }
    assert!(
        metrics
            .contains("http_requests_total{method=\"GET\",route=\"/api/notes\",status=\"200\"} 1"),
        "metrics:\n{metrics}"
    );
}
