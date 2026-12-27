use std::time::Duration;

use sqlx::{PgPool, postgres::PgPoolOptions};
use tower_sessions_sqlx_store::PostgresStore;

pub async fn connect(database_url: &str) -> Result<PgPool, sqlx::Error> {
    PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .connect(database_url)
        .await
}

pub async fn run_migrations(pool: &PgPool) -> Result<(), sqlx::Error> {
    sqlx::migrate!().run(pool).await?;
    PostgresStore::new(pool.clone()).migrate().await?;
    Ok(())
}
