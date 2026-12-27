use std::{env, net::SocketAddr};

use thiserror::Error;
use url::Url;

#[derive(Clone, Debug)]
pub struct Config {
    pub bind_addr: SocketAddr,
    pub database_url: String,
    pub app_origin: String,
    pub cookie_secure: bool,
    pub log_filter: String,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("{0} must be set")]
    Missing(&'static str),
    #[error("{name} is invalid: {value}")]
    Invalid { name: &'static str, value: String },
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
        let log_filter = env::var("LOG_FILTER").unwrap_or_else(|_| "info".to_owned());

        Ok(Self {
            bind_addr,
            database_url,
            app_origin,
            cookie_secure,
            log_filter,
        })
    }
}
