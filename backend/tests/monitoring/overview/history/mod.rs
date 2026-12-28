mod sampler;
mod windows;

use notes_backend::{db, features::monitoring::Monitoring};
use sqlx::PgPool;

use crate::common;

async fn app_with_monitoring(pool: PgPool, monitoring: Monitoring) -> axum::Router {
    let mut state = common::state(pool);
    state.monitoring = monitoring;
    db::run_migrations(&state.pool)
        .await
        .expect("database migrations should run");
    notes_backend::app::router(state)
}
