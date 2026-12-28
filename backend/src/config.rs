use std::{env, fmt, net::SocketAddr, time::Duration};

use thiserror::Error;
use url::Url;

pub const DEFAULT_SESSION_IDLE_TIMEOUT_SECS: u64 = 7 * 24 * 60 * 60;
pub const DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS: u64 = 30 * 24 * 60 * 60;
pub const DEFAULT_AUTH_IP_MAX_REQUESTS: u32 = 10;
pub const DEFAULT_AUTH_IP_WINDOW_SECS: u64 = 60;
pub const DEFAULT_LOGIN_MAX_FAILURES: u32 = 5;
pub const DEFAULT_LOGIN_LOCKOUT_SECS: u64 = 15 * 60;
pub const DEFAULT_LOG_FILTER: &str = "info";

#[derive(Clone, Debug)]
pub struct ThrottleConfig {
    pub auth_ip_max_requests: u32,
    pub auth_ip_window: Duration,
    pub login_max_failures: u32,
    pub login_lockout: Duration,
}

impl Default for ThrottleConfig {
    fn default() -> Self {
        Self {
            auth_ip_max_requests: DEFAULT_AUTH_IP_MAX_REQUESTS,
            auth_ip_window: Duration::from_secs(DEFAULT_AUTH_IP_WINDOW_SECS),
            login_max_failures: DEFAULT_LOGIN_MAX_FAILURES,
            login_lockout: Duration::from_secs(DEFAULT_LOGIN_LOCKOUT_SECS),
        }
    }
}

#[derive(Clone, PartialEq, Eq)]
pub struct SetupToken(String);

impl SetupToken {
    pub fn parse(value: String) -> Result<Self, ConfigError> {
        let length = value.chars().count();
        if !(16..=256).contains(&length) || value.chars().any(char::is_whitespace) {
            return Err(ConfigError::InvalidSetupToken);
        }
        Ok(Self(value))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for SetupToken {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("SetupToken(<redacted>)")
    }
}

#[derive(Clone, Debug)]
pub struct Config {
    pub bind_addr: SocketAddr,
    pub database_url: String,
    pub app_origin: String,
    pub cookie_secure: bool,
    pub log_filter: String,
    pub session_idle_timeout: Duration,
    pub session_absolute_timeout: Duration,
    pub throttle: ThrottleConfig,
    pub setup_token: Option<SetupToken>,
    pub metrics_bind_addr: Option<SocketAddr>,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("{0} must be set")]
    Missing(&'static str),
    #[error("{name} is invalid: {value}")]
    Invalid { name: &'static str, value: String },
    #[error("SETUP_TOKEN is invalid: must be 16 to 256 non-whitespace characters")]
    InvalidSetupToken,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        let bind_addr = env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:3000".to_owned());
        let bind_addr = bind_addr.parse().map_err(|_| ConfigError::Invalid {
            name: "BIND_ADDR",
            value: bind_addr,
        })?;

        let database_url =
            env::var("DATABASE_URL").map_err(|_| ConfigError::Missing("DATABASE_URL"))?;
        if database_url.trim().is_empty() {
            return Err(ConfigError::Missing("DATABASE_URL"));
        }

        let app_origin =
            env::var("APP_ORIGIN").unwrap_or_else(|_| "http://localhost:5173".to_owned());
        let parsed_origin = Url::parse(&app_origin).map_err(|_| ConfigError::Invalid {
            name: "APP_ORIGIN",
            value: app_origin.clone(),
        })?;
        if !matches!(parsed_origin.scheme(), "http" | "https") || parsed_origin.host_str().is_none()
        {
            return Err(ConfigError::Invalid {
                name: "APP_ORIGIN",
                value: app_origin,
            });
        }
        let app_origin = parsed_origin.origin().ascii_serialization();

        let cookie_secure = env::var("COOKIE_SECURE").unwrap_or_else(|_| "true".to_owned());
        let cookie_secure = cookie_secure.parse().map_err(|_| ConfigError::Invalid {
            name: "COOKIE_SECURE",
            value: cookie_secure,
        })?;
        let log_filter = env::var("LOG_FILTER").unwrap_or_else(|_| DEFAULT_LOG_FILTER.to_owned());

        let session_idle_timeout = parse_timeout(
            "SESSION_IDLE_TIMEOUT_SECS",
            DEFAULT_SESSION_IDLE_TIMEOUT_SECS,
        )?;
        let session_absolute_timeout = parse_timeout(
            "SESSION_ABSOLUTE_TIMEOUT_SECS",
            DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS,
        )?;
        let setup_token = parse_setup_token()?;
        let metrics_bind_addr = parse_metrics_bind_addr()?;

        let throttle = ThrottleConfig {
            auth_ip_max_requests: parse_positive_u32(
                "AUTH_IP_MAX_REQUESTS",
                DEFAULT_AUTH_IP_MAX_REQUESTS,
            )?,
            auth_ip_window: parse_timeout("AUTH_IP_WINDOW_SECS", DEFAULT_AUTH_IP_WINDOW_SECS)?,
            login_max_failures: parse_positive_u32(
                "LOGIN_MAX_FAILURES",
                DEFAULT_LOGIN_MAX_FAILURES,
            )?,
            login_lockout: parse_timeout("LOGIN_LOCKOUT_SECS", DEFAULT_LOGIN_LOCKOUT_SECS)?,
        };

        Ok(Self {
            bind_addr,
            database_url,
            app_origin,
            cookie_secure,
            log_filter,
            session_idle_timeout,
            session_absolute_timeout,
            throttle,
            setup_token,
            metrics_bind_addr,
        })
    }
}

fn parse_positive_u32(name: &'static str, default: u32) -> Result<u32, ConfigError> {
    let raw = env::var(name).unwrap_or_else(|_| default.to_string());
    let value: u32 = raw.parse().map_err(|_| ConfigError::Invalid {
        name,
        value: raw.clone(),
    })?;
    if value == 0 {
        return Err(ConfigError::Invalid { name, value: raw });
    }
    Ok(value)
}

fn parse_timeout(name: &'static str, default_secs: u64) -> Result<Duration, ConfigError> {
    let raw = env::var(name).unwrap_or_else(|_| default_secs.to_string());
    let secs: u64 = raw.parse().map_err(|_| ConfigError::Invalid {
        name,
        value: raw.clone(),
    })?;
    if secs == 0 {
        return Err(ConfigError::Invalid { name, value: raw });
    }
    Ok(Duration::from_secs(secs))
}

fn parse_setup_token() -> Result<Option<SetupToken>, ConfigError> {
    match env::var("SETUP_TOKEN") {
        Err(env::VarError::NotPresent) => Ok(None),
        Err(env::VarError::NotUnicode(_)) => Err(ConfigError::InvalidSetupToken),
        Ok(value) if value.is_empty() => Ok(None),
        Ok(value) => SetupToken::parse(value).map(Some),
    }
}

fn parse_metrics_bind_addr() -> Result<Option<SocketAddr>, ConfigError> {
    match env::var("METRICS_BIND_ADDR") {
        Err(env::VarError::NotPresent) => Ok(None),
        Err(env::VarError::NotUnicode(_)) => Err(ConfigError::Invalid {
            name: "METRICS_BIND_ADDR",
            value: "<non-unicode>".to_owned(),
        }),
        Ok(value) if value.is_empty() => Ok(None),
        Ok(value) => value.parse().map(Some).map_err(|_| ConfigError::Invalid {
            name: "METRICS_BIND_ADDR",
            value,
        }),
    }
}
