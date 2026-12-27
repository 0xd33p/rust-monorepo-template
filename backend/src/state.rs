use sqlx::PgPool;

use crate::config::Config;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub app_origin: String,
    pub cookie_secure: bool,
}

impl AppState {
    pub fn from_config(pool: PgPool, config: &Config) -> Self {
        Self {
            pool,
            app_origin: config.app_origin.clone(),
            cookie_secure: config.cookie_secure,
        }
    }
}
