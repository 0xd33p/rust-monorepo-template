use std::net::{IpAddr, SocketAddr};

use axum::{
    body::Body,
    extract::ConnectInfo,
    http::{
        Method, Request,
        header::{CONTENT_TYPE, ORIGIN},
    },
};
use serde_json::json;

use super::APP_ORIGIN;

fn default_ip() -> IpAddr {
    IpAddr::from([127, 0, 0, 1])
}

fn with_ip(builder: axum::http::request::Builder, ip: IpAddr) -> axum::http::request::Builder {
    builder.extension(ConnectInfo(SocketAddr::new(ip, 5000)))
}

pub fn status_request() -> Request<Body> {
    status_request_from(default_ip())
}

pub fn status_request_from(ip: IpAddr) -> Request<Body> {
    with_ip(
        Request::builder()
            .method(Method::GET)
            .uri("/api/setup/status"),
        ip,
    )
    .body(Body::empty())
    .expect("valid request")
}

pub fn admin_request(email: &str, password: &str) -> Request<Body> {
    admin_request_from(default_ip(), email, password)
}

pub fn admin_request_from(ip: IpAddr, email: &str, password: &str) -> Request<Body> {
    let body = json!({ "email": email, "password": password }).to_string();
    admin_body_request_from(ip, body)
}

pub fn admin_body_request(body: impl Into<String>) -> Request<Body> {
    admin_body_request_from(default_ip(), body)
}

pub fn admin_body_request_from(ip: IpAddr, body: impl Into<String>) -> Request<Body> {
    with_ip(
        Request::builder()
            .method(Method::POST)
            .uri("/api/setup/admin")
            .header(CONTENT_TYPE, "application/json")
            .header(ORIGIN, APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin"),
        ip,
    )
    .body(Body::from(body.into()))
    .expect("valid request")
}
