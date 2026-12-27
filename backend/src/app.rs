use axum::{Router, http::Request, middleware};
use axum_login::AuthManagerLayerBuilder;
use tower_http::trace::{DefaultOnResponse, MakeSpan, TraceLayer};
use tower_sessions::{SessionManagerLayer, cookie::SameSite};
use tower_sessions_sqlx_store::PostgresStore;
use tracing::{Level, Span};

use crate::{
    csrf,
    error::AppError,
    features::{auth, health},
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
        .with_path("/");
    let auth_layer =
        AuthManagerLayerBuilder::new(auth::AuthBackend::new(state.pool.clone()), session_layer)
            .build();

    let api = Router::new()
        .merge(health::routes())
        .merge(auth::routes())
        .layer(middleware::from_fn_with_state(state.clone(), csrf::protect));

    Router::new()
        .nest("/api", api)
        .fallback(not_found)
        .layer(auth_layer)
        .layer(
            TraceLayer::new_for_http()
                .make_span_with(RequestSpan)
                .on_response(DefaultOnResponse::new().level(Level::INFO)),
        )
        .with_state(state)
}

async fn not_found() -> AppError {
    AppError::not_found()
}
