use std::{net::IpAddr, time::Duration};

use app_backend::config::ThrottleConfig;
use axum::{
    Router,
    body::Body,
    extract::ConnectInfo,
    http::{HeaderValue, Method, Request, header::CONTENT_TYPE},
};

use crate::common;

pub fn throttle(
    auth_ip_max_requests: u32,
    auth_ip_window: Duration,
    login_max_failures: u32,
    login_lockout: Duration,
) -> ThrottleConfig {
    ThrottleConfig {
        auth_ip_max_requests,
        auth_ip_window,
        login_max_failures,
        login_lockout,
    }
}

pub fn malformed_login_from(ip: IpAddr) -> Request<Body> {
    Request::builder()
        .method(Method::POST)
        .uri("/api/auth/login")
        .header(CONTENT_TYPE, "application/json")
        .header("origin", common::APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin")
        .extension(ConnectInfo(std::net::SocketAddr::new(ip, 5000)))
        .body(Body::from("{\"email\":"))
        .expect("valid request")
}

pub fn with_forwarded_for(mut request: Request<Body>, value: &str) -> Request<Body> {
    request.headers_mut().insert(
        "x-forwarded-for",
        HeaderValue::from_str(value).expect("valid header value"),
    );
    request
}

pub async fn register_and_sign_out(app: &Router, ip: IpAddr, email: &str) {
    let registered = common::send(
        app,
        common::register_request_from(ip, email, common::VALID_PASSWORD),
    )
    .await;
    assert_eq!(registered.status, axum::http::StatusCode::CREATED);
    let cookie = registered.session_cookie_pair();
    let logout = common::send(app, common::logout_request(Some(&cookie))).await;
    assert_eq!(logout.status, axum::http::StatusCode::NO_CONTENT);
}
