#![allow(dead_code)]

pub mod database;
pub mod logging;
pub mod mail;
pub mod management_api;
pub mod monitoring;
pub mod security;
pub mod setup_api;

use std::{
    net::{IpAddr, SocketAddr},
    sync::Arc,
    time::Duration,
};

use app_backend::{
    app,
    config::{
        DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS, DEFAULT_SESSION_IDLE_TIMEOUT_SECS,
        EmailVerificationConfig, PasswordResetConfig, ThrottleConfig,
    },
    db,
    features::{auth::throttle::AuthIpLimiter, monitoring::Monitoring},
    mail::MailSender,
    proxy::TrustedProxies,
    state::AppState,
};
use axum::{
    Router,
    body::Body,
    extract::ConnectInfo,
    http::{
        HeaderMap, Method, Request, StatusCode,
        header::{CONTENT_TYPE, COOKIE, ORIGIN},
    },
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::PgPool;
use tower::ServiceExt;

pub const APP_ORIGIN: &str = "http://localhost:5173";
pub const VALID_PASSWORD: &str = "valid password 42";

pub fn ip(last_octet: u8) -> IpAddr {
    IpAddr::from([10, 0, 0, last_octet])
}

fn default_ip() -> IpAddr {
    IpAddr::from([127, 0, 0, 1])
}

fn with_ip(builder: axum::http::request::Builder, ip: IpAddr) -> axum::http::request::Builder {
    builder.extension(ConnectInfo(SocketAddr::new(ip, 5000)))
}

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
    state_with_lifetimes_and_throttle(
        pool,
        cookie_secure,
        session_idle_timeout,
        session_absolute_timeout,
        ThrottleConfig::default(),
    )
}

pub fn state_with_throttle(pool: PgPool, throttle: ThrottleConfig) -> AppState {
    state_with_lifetimes_and_throttle(
        pool,
        false,
        Duration::from_secs(DEFAULT_SESSION_IDLE_TIMEOUT_SECS),
        Duration::from_secs(DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS),
        throttle,
    )
}

fn state_with_lifetimes_and_throttle(
    pool: PgPool,
    cookie_secure: bool,
    session_idle_timeout: Duration,
    session_absolute_timeout: Duration,
    throttle: ThrottleConfig,
) -> AppState {
    state_with_settings(
        pool,
        cookie_secure,
        session_idle_timeout,
        session_absolute_timeout,
        throttle,
    )
}

fn state_with_settings(
    pool: PgPool,
    cookie_secure: bool,
    session_idle_timeout: Duration,
    session_absolute_timeout: Duration,
    throttle: ThrottleConfig,
) -> AppState {
    logging::ensure_default_subscriber();
    let monitoring = Monitoring::with_pool(pool.clone());
    AppState {
        pool,
        app_origin: APP_ORIGIN.to_owned(),
        cookie_secure,
        session_idle_timeout,
        session_absolute_timeout,
        throttle,
        trusted_proxies: TrustedProxies::default(),
        password_reset: PasswordResetConfig::default(),
        email_verification: EmailVerificationConfig::default(),
        mail: None,
        auth_ip_limiter: Arc::new(AuthIpLimiter::default()),
        monitoring,
    }
}

pub fn state_with_password_reset(
    pool: PgPool,
    password_reset: PasswordResetConfig,
    mail: Option<Arc<dyn MailSender>>,
) -> AppState {
    let mut state = state(pool);
    state.password_reset = password_reset;
    state.mail = mail;
    state
}

pub async fn setup_with_password_reset(
    pool: PgPool,
    password_reset: PasswordResetConfig,
    mail: Option<Arc<dyn MailSender>>,
) -> Router {
    setup_router(state_with_password_reset(pool, password_reset, mail)).await
}

pub fn state_with_email_verification(
    pool: PgPool,
    email_verification: EmailVerificationConfig,
    mail: Option<Arc<dyn MailSender>>,
) -> AppState {
    let mut state = state(pool);
    state.email_verification = email_verification;
    state.mail = mail;
    state
}

pub async fn setup_with_email_verification(
    pool: PgPool,
    email_verification: EmailVerificationConfig,
    mail: Option<Arc<dyn MailSender>>,
) -> Router {
    setup_router(state_with_email_verification(
        pool,
        email_verification,
        mail,
    ))
    .await
}

pub async fn setup_with_monitoring_and_mail(
    pool: PgPool,
    mail: Option<Arc<dyn MailSender>>,
) -> (Router, Monitoring) {
    let mut state = state(pool);
    state.mail = mail;
    let monitoring = state.monitoring.clone();
    (setup_router(state).await, monitoring)
}

pub async fn setup_with_throttle_and_mail(
    pool: PgPool,
    throttle: ThrottleConfig,
    mail: Option<Arc<dyn MailSender>>,
) -> Router {
    let mut state = state_with_throttle(pool, throttle);
    state.mail = mail;
    setup_router(state).await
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

async fn setup_router(state: AppState) -> Router {
    db::run_migrations(&state.pool)
        .await
        .expect("database migrations should run");
    app::router(state)
}

pub async fn setup_with_monitoring(pool: PgPool) -> (Router, Monitoring) {
    let state = state(pool);
    let monitoring = state.monitoring.clone();
    (setup_router(state).await, monitoring)
}

pub async fn setup_with_monitoring_instance(pool: PgPool, monitoring: Monitoring) -> Router {
    let mut state = state(pool);
    state.monitoring = monitoring;
    setup_router(state).await
}

pub async fn setup_with_lifetimes(
    pool: PgPool,
    cookie_secure: bool,
    session_idle_timeout: Duration,
    session_absolute_timeout: Duration,
) -> Router {
    setup_router(state_with(
        pool,
        cookie_secure,
        session_idle_timeout,
        session_absolute_timeout,
    ))
    .await
}

pub async fn setup_with_throttle(pool: PgPool, throttle: ThrottleConfig) -> Router {
    setup_router(state_with_throttle(pool, throttle)).await
}

pub async fn setup_with_throttle_and_proxies(
    pool: PgPool,
    throttle: ThrottleConfig,
    trusted_proxies: TrustedProxies,
) -> Router {
    let mut state = state_with_throttle(pool, throttle);
    state.trusted_proxies = trusted_proxies;
    setup_router(state).await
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
    register_request_from(default_ip(), email, password)
}

pub fn register_request_from(ip: IpAddr, email: &str, password: &str) -> Request<Body> {
    let builder = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/register")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    with_ip(builder, ip)
        .body(Body::from(
            json!({ "email": email, "password": password }).to_string(),
        ))
        .expect("valid request")
}

pub fn me_request(cookie: Option<&str>) -> Request<Body> {
    me_request_from(default_ip(), cookie)
}

pub fn me_request_from(ip: IpAddr, cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().method(Method::GET).uri("/api/auth/me");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    with_ip(builder, ip)
        .body(Body::empty())
        .expect("valid request")
}

pub fn forgot_password_request(email: &str) -> Request<Body> {
    forgot_password_request_from(default_ip(), email)
}

pub fn forgot_password_request_from(ip: IpAddr, email: &str) -> Request<Body> {
    with_ip(
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/password/forgot")
            .header(CONTENT_TYPE, "application/json")
            .header(ORIGIN, APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin"),
        ip,
    )
    .body(Body::from(json!({ "email": email }).to_string()))
    .expect("valid request")
}

pub fn reset_password_request(token: &str, new_password: &str) -> Request<Body> {
    reset_password_request_from(default_ip(), token, new_password)
}

pub fn reset_password_request_from(ip: IpAddr, token: &str, new_password: &str) -> Request<Body> {
    with_ip(
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/password/reset")
            .header(CONTENT_TYPE, "application/json")
            .header(ORIGIN, APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin"),
        ip,
    )
    .body(Body::from(
        json!({ "token": token, "new_password": new_password }).to_string(),
    ))
    .expect("valid request")
}

pub fn verify_email_request(token: &str) -> Request<Body> {
    verify_email_request_from(default_ip(), token)
}

pub fn verify_email_request_from(ip: IpAddr, token: &str) -> Request<Body> {
    verify_email_body_request_from(ip, json!({ "token": token }).to_string())
}

pub fn verify_email_body_request(body: impl Into<String>) -> Request<Body> {
    verify_email_body_request_from(default_ip(), body)
}

pub fn verify_email_body_request_from(ip: IpAddr, body: impl Into<String>) -> Request<Body> {
    with_ip(
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/verify-email")
            .header(CONTENT_TYPE, "application/json")
            .header(ORIGIN, APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin"),
        ip,
    )
    .body(Body::from(body.into()))
    .expect("valid request")
}

pub fn resend_verification_request(email: &str) -> Request<Body> {
    resend_verification_request_from(default_ip(), email)
}

pub fn resend_verification_request_from(ip: IpAddr, email: &str) -> Request<Body> {
    resend_verification_body_request_from(ip, json!({ "email": email }).to_string())
}

pub fn resend_verification_body_request(body: impl Into<String>) -> Request<Body> {
    resend_verification_body_request_from(default_ip(), body)
}

pub fn resend_verification_body_request_from(ip: IpAddr, body: impl Into<String>) -> Request<Body> {
    with_ip(
        Request::builder()
            .method(Method::POST)
            .uri("/api/auth/resend-verification")
            .header(CONTENT_TYPE, "application/json")
            .header(ORIGIN, APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin"),
        ip,
    )
    .body(Body::from(body.into()))
    .expect("valid request")
}

pub fn verify_email_request_with_cookie(token: &str, cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/verify-email")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    with_ip(builder, default_ip())
        .body(Body::from(json!({ "token": token }).to_string()))
        .expect("valid request")
}

pub fn change_password_request(
    cookie: Option<&str>,
    current_password: &str,
    new_password: &str,
) -> Request<Body> {
    change_password_request_from(default_ip(), cookie, current_password, new_password)
}

pub fn change_password_request_from(
    ip: IpAddr,
    cookie: Option<&str>,
    current_password: &str,
    new_password: &str,
) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/auth/password/change")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    with_ip(builder, ip)
        .body(Body::from(
            json!({
                "current_password": current_password,
                "new_password": new_password
            })
            .to_string(),
        ))
        .expect("valid request")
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

pub fn admin_login_request(email: &str, password: &str) -> Request<Body> {
    admin_login_request_with(default_ip(), email, password, None)
}

pub fn admin_login_request_with_cookie(
    email: &str,
    password: &str,
    cookie: Option<&str>,
) -> Request<Body> {
    admin_login_request_with(default_ip(), email, password, cookie)
}

fn admin_login_request_with(
    ip: IpAddr,
    email: &str,
    password: &str,
    cookie: Option<&str>,
) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::POST)
        .uri("/api/admin/session")
        .header(CONTENT_TYPE, "application/json")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    with_ip(builder, ip)
        .body(Body::from(
            json!({ "email": email, "password": password }).to_string(),
        ))
        .expect("valid request")
}

pub fn admin_session_request(cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::GET)
        .uri("/api/admin/session");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}

pub fn admin_logout_request(cookie: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(Method::DELETE)
        .uri("/api/admin/session")
        .header(ORIGIN, APP_ORIGIN)
        .header("x-csrf", "1")
        .header("sec-fetch-site", "same-origin");
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}

pub async fn admin_login_cookie(app: &Router, email: &str) -> String {
    admin_login_cookie_with_password(app, email, VALID_PASSWORD).await
}

pub async fn admin_login_cookie_with_password(app: &Router, email: &str, password: &str) -> String {
    admin_login_cookie_from(app, default_ip(), email, password).await
}

pub async fn admin_login_cookie_from(
    app: &Router,
    ip: IpAddr,
    email: &str,
    password: &str,
) -> String {
    let response = send(app, admin_login_request_with(ip, email, password, None)).await;
    assert_eq!(response.status, StatusCode::OK, "admin login for {email}");
    response.session_cookie_pair()
}

pub fn login_request(email: &str, password: &str) -> Request<Body> {
    login_request_from(default_ip(), email, password)
}

pub fn login_request_from(ip: IpAddr, email: &str, password: &str) -> Request<Body> {
    login_request_with(ip, email, password, None)
}

pub fn login_request_with_cookie(
    email: &str,
    password: &str,
    cookie: Option<&str>,
) -> Request<Body> {
    login_request_with(default_ip(), email, password, cookie)
}

fn login_request_with(
    ip: IpAddr,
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
    with_ip(builder, ip)
        .body(Body::from(
            json!({ "email": email, "password": password }).to_string(),
        ))
        .expect("valid request")
}
