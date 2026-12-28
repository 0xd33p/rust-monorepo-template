use axum::{
    body::Body,
    http::{Method, Request, header::COOKIE},
};

pub fn overview_request(cookie: Option<&str>) -> Request<Body> {
    overview_request_with_query(cookie, None)
}

pub fn overview_request_with_query(cookie: Option<&str>, query: Option<&str>) -> Request<Body> {
    let uri = match query {
        Some(query) => format!("/api/monitoring/overview?{query}"),
        None => "/api/monitoring/overview".to_owned(),
    };
    let mut builder = Request::builder().method(Method::GET).uri(uri);
    if let Some(cookie) = cookie {
        builder = builder.header(COOKIE, cookie);
    }
    builder.body(Body::empty()).expect("valid request")
}
