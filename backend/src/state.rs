use std::{path::PathBuf, sync::Arc, time::Duration};

use sqlx::PgPool;

use crate::{
    config::{Config, SetupToken, ThrottleConfig},
    features::{auth::throttle::AuthIpLimiter, monitoring::Monitoring},
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub app_origin: String,
    pub cookie_secure: bool,
    pub session_idle_timeout: Duration,
    pub session_absolute_timeout: Duration,
    pub throttle: ThrottleConfig,
    pub auth_ip_limiter: Arc<AuthIpLimiter>,
    pub setup_token: Option<SetupToken>,
    pub setup_token_file: Option<PathBuf>,
    pub monitoring: Monitoring,
}

impl AppState {
    pub fn from_config(pool: PgPool, config: &Config) -> Self {
        let monitoring = Monitoring::with_pool(pool.clone());
        Self {
            pool,
            app_origin: config.app_origin.clone(),
            cookie_secure: config.cookie_secure,
            session_idle_timeout: config.session_idle_timeout,
            session_absolute_timeout: config.session_absolute_timeout,
            throttle: config.throttle.clone(),
            auth_ip_limiter: Arc::new(AuthIpLimiter::default()),
            setup_token: config.setup_token.clone(),
            setup_token_file: None,
            monitoring,
        }
    }
}
