use std::{net::IpAddr, time::Duration};

use app_backend::proxy::TrustedProxies;
use axum::{Router, http::StatusCode};
use sqlx::PgPool;

use crate::{common, support};

fn proxies(raw: &str) -> TrustedProxies {
    raw.parse().expect("valid trusted proxies")
}

fn limited_throttle() -> app_backend::config::ThrottleConfig {
    support::throttle(3, Duration::from_secs(60), 100, Duration::from_secs(60))
}

async fn malformed_login(
    app: &Router,
    peer: IpAddr,
    forwarded: Option<&str>,
) -> common::TestResponse {
    let request = support::malformed_login_from(peer);
    let request = match forwarded {
        Some(value) => support::with_forwarded_for(request, value),
        None => request,
    };
    common::send(app, request).await
}

#[sqlx::test]
async fn empty_trusted_proxies_ignore_forwarded_headers(pool: PgPool) {
    let app = common::setup_with_throttle(pool, limited_throttle()).await;
    let peer = common::ip(1);

    for forwarded in ["203.0.113.1", "203.0.113.2", "203.0.113.3"] {
        let response = malformed_login(&app, peer, Some(forwarded)).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(&app, peer, Some("203.0.113.4")).await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");
}

#[sqlx::test]
async fn untrusted_peer_ignores_forwarded_headers(pool: PgPool) {
    let app = common::setup_with_throttle_and_proxies(
        pool,
        limited_throttle(),
        proxies("192.168.1.0/24"),
    )
    .await;
    let peer = common::ip(1);

    for forwarded in ["203.0.113.1", "203.0.113.2", "10.0.0.1"] {
        let response = malformed_login(&app, peer, Some(forwarded)).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(&app, peer, Some("203.0.113.9")).await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");
}

#[sqlx::test]
async fn trusted_proxy_resolves_client_and_keeps_buckets_independent(pool: PgPool) {
    let app =
        common::setup_with_throttle_and_proxies(pool, limited_throttle(), proxies("10.0.0.1"))
            .await;
    let proxy = common::ip(1);

    for _ in 0..3 {
        let response = malformed_login(&app, proxy, Some("203.0.113.7")).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(&app, proxy, Some("203.0.113.7")).await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);

    let other_client = malformed_login(&app, proxy, Some("203.0.113.8")).await;
    assert_eq!(other_client.status, StatusCode::BAD_REQUEST);
}

#[sqlx::test]
async fn spoofed_leftmost_address_is_ignored(pool: PgPool) {
    let app =
        common::setup_with_throttle_and_proxies(pool, limited_throttle(), proxies("10.0.0.1"))
            .await;
    let proxy = common::ip(1);

    for spoofed in ["198.51.100.1", "198.51.100.2", "198.51.100.3"] {
        let forwarded = format!("{spoofed}, 203.0.113.7");
        let response = malformed_login(&app, proxy, Some(&forwarded)).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(&app, proxy, Some("198.51.100.4, 203.0.113.7")).await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_client = malformed_login(&app, proxy, Some("198.51.100.1, 203.0.113.8")).await;
    assert_eq!(other_client.status, StatusCode::BAD_REQUEST);
}

#[sqlx::test]
async fn multi_hop_trusted_proxies_are_skipped(pool: PgPool) {
    let app = common::setup_with_throttle_and_proxies(
        pool,
        limited_throttle(),
        proxies("10.0.0.1, 10.0.0.0/24"),
    )
    .await;
    let proxy = common::ip(1);

    for forwarded in [
        "203.0.113.7, 10.0.0.5, 10.0.0.6",
        "198.51.100.1, 203.0.113.7, 10.0.0.5, 10.0.0.6",
        "203.0.113.7, 10.0.0.20",
    ] {
        let response = malformed_login(&app, proxy, Some(forwarded)).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(
        &app,
        proxy,
        Some("198.51.100.2, 203.0.113.7, 10.0.0.5, 10.0.0.6"),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(limited.json()["error"]["code"], "rate_limited");

    let other_client = malformed_login(&app, proxy, Some("203.0.113.8, 10.0.0.5, 10.0.0.6")).await;
    assert_eq!(other_client.status, StatusCode::BAD_REQUEST);
}

#[sqlx::test]
async fn all_trusted_entries_use_leftmost_address(pool: PgPool) {
    let app =
        common::setup_with_throttle_and_proxies(pool, limited_throttle(), proxies("10.0.0.0/24"))
            .await;
    let proxy = common::ip(1);

    for forwarded in ["10.0.0.8", "10.0.0.8, 10.0.0.20", "10.0.0.8, 10.0.0.21"] {
        let response = malformed_login(&app, proxy, Some(forwarded)).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(&app, proxy, Some("10.0.0.8, 10.0.0.30")).await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);

    let other_client = malformed_login(&app, proxy, Some("10.0.0.11, 10.0.0.9")).await;
    assert_eq!(other_client.status, StatusCode::BAD_REQUEST);
}

#[sqlx::test]
async fn ipv6_proxy_and_cidr_resolve_client(pool: PgPool) {
    let app = common::setup_with_throttle_and_proxies(
        pool,
        limited_throttle(),
        proxies("2001:db8:1::/48"),
    )
    .await;
    let proxy: IpAddr = "2001:db8:1::10".parse().expect("proxy address");

    for _ in 0..3 {
        let response = malformed_login(&app, proxy, Some("2001:db9::7, 2001:db8:1::20")).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    let limited = malformed_login(&app, proxy, Some("2001:db9::7, 2001:db8:1::20")).await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);

    let other_client = malformed_login(&app, proxy, Some("2001:db9::8, 2001:db8:1::20")).await;
    assert_eq!(other_client.status, StatusCode::BAD_REQUEST);
}

#[sqlx::test]
async fn missing_empty_and_malformed_forwarded_headers_fall_back_to_peer(pool: PgPool) {
    let app =
        common::setup_with_throttle_and_proxies(pool, limited_throttle(), proxies("10.0.0.1"))
            .await;
    let proxy = common::ip(1);

    for forwarded in [None, Some(""), Some("   ")] {
        let response = malformed_login(&app, proxy, forwarded).await;
        assert_eq!(response.status, StatusCode::BAD_REQUEST);
    }

    for forwarded in ["not-an-ip", "203.0.113.7, garbage", "203.0.113.7,"] {
        let response = malformed_login(&app, proxy, Some(forwarded)).await;
        assert_eq!(response.status, StatusCode::TOO_MANY_REQUESTS);
        assert_eq!(response.json()["error"]["code"], "rate_limited");
    }
}

#[sqlx::test]
async fn setup_throttling_uses_resolved_client_ip(pool: PgPool) {
    let throttle = support::throttle(2, Duration::from_secs(60), 100, Duration::from_secs(60));
    let app = common::setup_with_throttle_and_proxies(pool, throttle, proxies("10.0.0.1")).await;
    let proxy = common::ip(1);

    for _ in 0..2 {
        let request = support::with_forwarded_for(
            common::setup_api::status_request_from(proxy),
            "203.0.113.7",
        );
        let response = common::send(&app, request).await;
        assert_eq!(response.status, StatusCode::OK);
    }

    let limited = common::send(
        &app,
        support::with_forwarded_for(common::setup_api::status_request_from(proxy), "203.0.113.7"),
    )
    .await;
    assert_eq!(limited.status, StatusCode::TOO_MANY_REQUESTS);

    let other_client = common::send(
        &app,
        support::with_forwarded_for(common::setup_api::status_request_from(proxy), "203.0.113.8"),
    )
    .await;
    assert_eq!(other_client.status, StatusCode::OK);
}
