#![allow(dead_code)]

use std::time::Duration;

use axum::{
    Router,
    body::Body,
    http::{
        HeaderMap, Method, Request, StatusCode,
        header::{CONTENT_TYPE, COOKIE, ORIGIN},
    },
};
use http_body_util::BodyExt;
use notes_backend::{
    app,
    config::{DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS, DEFAULT_SESSION_IDLE_TIMEOUT_SECS},
    db,
    state::AppState,
};
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

pub const APP_ORIGIN: &str = "http://localhost:5173";
pub const VALID_PASSWORD: &str = "valid password 42";

pub fn state(pool: PgPool) -> AppState {
    state_with(
        pool,
        false,
        Duration::from_secs(DEFAULT_SESSION_IDLE_TIMEOUT_SECS),
        Duration::from_secs(DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS),
    )
}

pub fn state_with(
    pool: PgPool,
    cookie_secure: bool,
    session_idle_timeout: Duration,
    session_absolute_timeout: Duration,
) -> AppState {
    AppState {
        pool,
        app_origin: APP_ORIGIN.to_owned(),
        cookie_secure,
        session_idle_timeout,
        session_absolute_timeout,
    }
}

pub struct TestResponse {
    pub status: StatusCode,
    pub headers: HeaderMap,
    pub body: Vec<u8>,
}

impl TestResponse {
    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.body).expect("JSON response body")
    }

    pub fn text(&self) -> String {
        String::from_utf8(self.body.clone()).expect("UTF-8 response body")
    }

    pub fn set_cookies(&self) -> Vec<String> {
        self.headers
            .get_all("set-cookie")
            .iter()
            .filter_map(|value| value.to_str().ok().map(str::to_owned))
            .collect()
    }

    pub fn session_set_cookie(&self) -> String {
        self.set_cookies()
            .into_iter()
            .find(|cookie| cookie.starts_with("session="))
            .expect("session Set-Cookie header")
    }

    pub fn session_cookie_pair(&self) -> String {
        self.session_set_cookie()
            .split(';')
            .next()
            .expect("cookie pair")
            .to_owned()
    }
}

pub async fn setup(pool: PgPool) -> Router {
    setup_with(pool, false).await
}

pub async fn setup_with(pool: PgPool, cookie_secure: bool) -> Router {
    setup_with_lifetimes(
        pool,
        cookie_secure,
        Duration::from_secs(DEFAULT_SESSION_IDLE_TIMEOUT_SECS),
        Duration::from_secs(DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS),
    )
    .await
}

pub async fn setup_with_lifetimes(
    pool: PgPool,
    cookie_secure: bool,
    session_idle_timeout: Duration,
    session_absolute_timeout: Duration,
) -> Router {
    db::run_migrations(&pool)
        .await
        .expect("database migrations should run");
    app::router(state_with(
        pool,
        cookie_secure,
        session_idle_timeout,
        session_absolute_timeout,
    ))
}

pub async fn send(app: &Router, request: Request<Body>) -> TestResponse {
    let response = app
        .clone()
        .oneshot(request)
        .await
        .expect("app should respond");
    let status = response.status();
    let headers = response.headers().clone();
    let body = response
        .into_body()
        .collect()
        .await
        .expect("response body should collect")
        .to_bytes()
        .to_vec();

    TestResponse {
        status,
        headers,
        body,
    }
}

pub fn get(uri: &str) -> Request<Body> {
    Request::builder()
        .uri(uri)
        .body(Body::empty())
        .expect("valid request")
}

pub fn register_request(email: &str, password: &str) -> Request<Body> {
    Request::builder()
        .method(Method::POST)
        .uri("/api/auth/register")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin")
        .body(Body::from(
            json!({ "email": email, "password": password }).to_string(),
        ))
        .expect("valid request")
}

pub fn me_request(cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().method(Method::GET).uri("/api/auth/me");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}

pub fn logout_request(cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/logout")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}

pub fn login_request(email: &str, password: &str) -> Request<Body> {
    login_request_with_cookie(email, password, None)
}

pub fn login_request_with_cookie(
    email: &str,
    password: &str,
    cookie: Option<&str>,
) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/login")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    builder
        .body(Body::from(
            json!({ "email": email, "password": password }).to_string(),
        ))
        .expect("valid request")
}
