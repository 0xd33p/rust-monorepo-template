use axum::{
    Router,
    body::HttpBody as _,
    http::{Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
};
use axum_login::AuthManagerLayerBuilder;
use tower_http::trace::{DefaultOnResponse, MakeSpan, TraceLayer};
use tower_sessions::{Expiry, SessionManagerLayer, cookie::SameSite};
use tower_sessions_sqlx_store::PostgresStore;
use tracing::{Level, Span};

use crate::{
    csrf,
    error::AppError,
    features::{
        auth::{self, session::to_time_duration},
        health, monitoring, rbac, setup,
    },
    product, security,
    state::AppState,
};

#[derive(Clone, Default)]
struct RequestSpan;

impl<B> MakeSpan<B> for RequestSpan {
    fn make_span(&mut self, request: &Request<B>) -> Span {
        let method = request.method();
        let path = request.uri().path();
        tracing::info_span!("request", %method, %path)
    }
}

pub fn router(state: AppState) -> Router {
    let session_store = PostgresStore::new(state.pool.clone());
    let session_layer = SessionManagerLayer::new(session_store)
        .with_name("session")
        .with_http_only(true)
        .with_same_site(SameSite::Lax)
        .with_secure(state.cookie_secure)
        .with_path("/")
        .with_expiry(Expiry::OnInactivity(to_time_duration(
            state.session_idle_timeout,
        )));
    let auth_layer = AuthManagerLayerBuilder::new(
        auth::AuthBackend::new(
            state.pool.clone(),
            state.throttle.clone(),
            state.monitoring.clone(),
        ),
        session_layer,
    )
    .build();

    let session_api = Router::new()
        .merge(auth::routes(state.clone()))
        .merge(setup::routes(state.clone()))
        .merge(product::routes())
        .merge(rbac::routes())
        .merge(monitoring::routes())
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::session::enforce_lifetime,
        ))
        .layer(auth_layer)
        .layer(middleware::from_fn(auth_error_envelope));

    let api = Router::new()
        .merge(health::routes())
        .merge(session_api)
        .layer(middleware::from_fn_with_state(state.clone(), csrf::protect));

    Router::new()
        .nest("/api", api)
        .fallback(not_found)
        .method_not_allowed_fallback(method_not_allowed)
        .layer(middleware::from_fn_with_state(
            state.monitoring.clone(),
            monitoring::record_request,
        ))
        .layer(
            TraceLayer::new_for_http()
                .make_span_with(RequestSpan)
                .on_response(DefaultOnResponse::new().level(Level::INFO)),
        )
        .layer(middleware::from_fn(security::headers))
        .with_state(state)
}

async fn auth_error_envelope(request: axum::extract::Request, next: Next) -> Response {
    let response = next.run(request).await;
    if response.status() == StatusCode::INTERNAL_SERVER_ERROR
        && response.body().size_hint().exact() == Some(0)
    {
        return AppError::internal().into_response();
    }
    response
}

async fn not_found() -> AppError {
    AppError::not_found()
}

async fn method_not_allowed() -> AppError {
    AppError::method_not_allowed()
}
