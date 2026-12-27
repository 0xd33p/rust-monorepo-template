use std::time::Duration;

use sqlx::PgPool;

use crate::config::Config;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub app_origin: String,
    pub cookie_secure: bool,
    pub session_idle_timeout: Duration,
    pub session_absolute_timeout: Duration,
}

impl AppState {
    pub fn from_config(pool: PgPool, config: &Config) -> Self {
        Self {
            pool,
            app_origin: config.app_origin.clone(),
            cookie_secure: config.cookie_secure,
            session_idle_timeout: config.session_idle_timeout,
            session_absolute_timeout: config.session_absolute_timeout,
        }
    }
}
