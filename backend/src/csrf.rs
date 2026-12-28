use axum::{
    extract::{Request, State},
    http::{HeaderMap, Method, header},
    middleware::Next,
    response::Response,
};
use url::Url;

use crate::{error::AppError, features::monitoring::AuthEvent, state::AppState};

pub async fn protect(
    State(state): State<AppState>,
    request: Request,
    next: Next,
) -> Result<Response, AppError> {
    if is_unsafe(request.method()) && !is_valid(&request, &state.app_origin) {
        state.monitoring.record_auth_event(AuthEvent::CsrfRejected);
        return Err(AppError::csrf_failed());
    }

    Ok(next.run(request).await)
}

fn is_unsafe(method: &Method) -> bool {
    !matches!(*method, Method::GET | Method::HEAD | Method::OPTIONS)
}

fn is_valid(request: &Request, app_origin: &str) -> bool {
    if !sec_fetch_site_allows(request.headers()) {
        return false;
    }
    if request
        .headers()
        .get("x-csrf")
        .and_then(|value| value.to_str().ok())
        != Some("1")
    {
        return false;
    }

    match request.headers().get(header::ORIGIN) {
        Some(value) => value
            .to_str()
            .ok()
            .is_some_and(|origin| origin_matches(origin, app_origin)),
        None => request
            .headers()
            .get(header::REFERER)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|referer| origin_matches(referer, app_origin)),
    }
}

fn sec_fetch_site_allows(headers: &HeaderMap) -> bool {
    match headers.get("sec-fetch-site") {
        Some(value) => value
            .to_str()
            .ok()
            .is_some_and(|site| matches!(site, "same-origin" | "none")),
        None => true,
    }
}

fn origin_matches(value: &str, app_origin: &str) -> bool {
    Url::parse(value).is_ok_and(|url| url.origin().ascii_serialization() == app_origin)
}
