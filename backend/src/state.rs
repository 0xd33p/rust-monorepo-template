use std::sync::Arc;

use sqlx::PgPool;

use crate::{
    config::{Config, ConfigError, EmailVerificationConfig, PasswordResetConfig, ThrottleConfig},
    features::{auth::throttle::AuthIpLimiter, monitoring::Monitoring},
    mail::{MailSender, SmtpMailer},
    proxy::TrustedProxies,
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub app_origin: String,
    pub cookie_secure: bool,
    pub session_idle_timeout: std::time::Duration,
    pub session_absolute_timeout: std::time::Duration,
    pub throttle: ThrottleConfig,
    pub trusted_proxies: TrustedProxies,
    pub password_reset: PasswordResetConfig,
    pub email_verification: EmailVerificationConfig,
    pub mail: Option<Arc<dyn MailSender>>,
    pub auth_ip_limiter: Arc<AuthIpLimiter>,
    pub monitoring: Monitoring,
}

impl AppState {
    pub fn from_config(pool: PgPool, config: &Config) -> Result<Self, ConfigError> {
        let mail = match &config.smtp {
            Some(smtp) => Some(Arc::new(SmtpMailer::new(smtp)?) as Arc<dyn MailSender>),
            None => None,
        };
        let monitoring = Monitoring::with_pool(pool.clone());
        Ok(Self {
            pool,
            app_origin: config.app_origin.clone(),
            cookie_secure: config.cookie_secure,
            session_idle_timeout: config.session_idle_timeout,
            session_absolute_timeout: config.session_absolute_timeout,
            throttle: config.throttle.clone(),
            trusted_proxies: config.trusted_proxies.clone(),
            password_reset: config.password_reset.clone(),
            email_verification: config.email_verification.clone(),
            mail,
            auth_ip_limiter: Arc::new(AuthIpLimiter::default()),
            monitoring,
        })
    }
}
