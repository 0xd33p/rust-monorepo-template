use axum::{
    body::Body,
    http::{
        Method, Request,
        header::{CONTENT_TYPE, ORIGIN},
    },
};
use serde_json::{Value, json};

use super::APP_ORIGIN;

fn request(method: Method, uri: &str, cookie: Option<&str>, body: Option<String>) -> Request<Body> {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(cookie) = cookie {
        builder = builder.header("cookie", cookie);
    }
    if body.is_some() {
        builder = builder
            .header(CONTENT_TYPE, "application/json")
            .header(ORIGIN, APP_ORIGIN)
            .header("x-csrf", "1")
            .header("sec-fetch-site", "same-origin");
    }
    builder
        .body(body.map_or_else(Body::empty, Body::from))
        .expect("valid request")
}

pub fn permissions_request(cookie: Option<&str>) -> Request<Body> {
    request(Method::GET, "/api/permissions", cookie, None)
}

pub fn roles_request(cookie: Option<&str>) -> Request<Body> {
    request(Method::GET, "/api/roles", cookie, None)
}

pub fn role_payload(name: &str, permissions: &[&str]) -> Value {
    json!({ "name": name, "permissions": permissions })
}

pub fn create_role_request(cookie: Option<&str>, payload: Value) -> Request<Body> {
    create_role_body_request(cookie, &payload.to_string())
}

pub fn create_role_body_request(cookie: Option<&str>, body: &str) -> Request<Body> {
    request(Method::POST, "/api/roles", cookie, Some(body.to_owned()))
}

pub fn update_role_request(cookie: Option<&str>, id: &str, payload: Value) -> Request<Body> {
    update_role_body_request(cookie, id, &payload.to_string())
}

pub fn update_role_body_request(cookie: Option<&str>, id: &str, body: &str) -> Request<Body> {
    request(
        Method::PUT,
        &format!("/api/roles/{id}"),
        cookie,
        Some(body.to_owned()),
    )
}

pub fn delete_role_request(cookie: Option<&str>, id: &str) -> Request<Body> {
    request(
        Method::DELETE,
        &format!("/api/roles/{id}"),
        cookie,
        Some(String::new()),
    )
}

pub fn users_request(cookie: Option<&str>, email: &str) -> Request<Body> {
    let query = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("email", email)
        .finish();
    request(Method::GET, &format!("/api/users?{query}"), cookie, None)
}

pub fn replace_user_roles_request(
    cookie: Option<&str>,
    user_id: &str,
    role_ids: &[&str],
) -> Request<Body> {
    replace_user_roles_body_request(
        cookie,
        user_id,
        &json!({ "role_ids": role_ids }).to_string(),
    )
}

pub fn replace_user_roles_body_request(
    cookie: Option<&str>,
    user_id: &str,
    body: &str,
) -> Request<Body> {
    request(
        Method::PUT,
        &format!("/api/users/{user_id}/roles"),
        cookie,
        Some(body.to_owned()),
    )
}

pub fn delete_user_request(cookie: Option<&str>, user_id: &str) -> Request<Body> {
    request(
        Method::DELETE,
        &format!("/api/users/{user_id}"),
        cookie,
        Some(String::new()),
    )
}
