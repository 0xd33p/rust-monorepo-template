use std::{
    env::{self, VarError},
    fmt,
    net::SocketAddr,
    time::Duration,
};

use thiserror::Error;
use url::Url;

use crate::proxy::TrustedProxies;

pub const DEFAULT_SESSION_IDLE_TIMEOUT_SECS: u64 = 7 * 24 * 60 * 60;
pub const DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS: u64 = 30 * 24 * 60 * 60;
pub const DEFAULT_AUTH_IP_MAX_REQUESTS: u32 = 10;
pub const DEFAULT_AUTH_IP_WINDOW_SECS: u64 = 60;
pub const DEFAULT_LOGIN_MAX_FAILURES: u32 = 5;
pub const DEFAULT_LOGIN_LOCKOUT_SECS: u64 = 15 * 60;
pub const DEFAULT_LOG_FILTER: &str = "info";
pub const DEFAULT_PASSWORD_RESET_TTL_SECS: u64 = 30 * 60;
pub const DEFAULT_PASSWORD_RESET_COOLDOWN_SECS: u64 = 60;
pub const DEFAULT_EMAIL_VERIFICATION_TTL_SECS: u64 = 24 * 60 * 60;
pub const DEFAULT_EMAIL_VERIFICATION_COOLDOWN_SECS: u64 = 60;
pub const DEFAULT_SMTP_PORT: u16 = 587;
pub const DEFAULT_SMTP_TLS: &str = "starttls";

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

#[derive(Clone, Debug)]
pub struct PasswordResetConfig {
    pub token_ttl: Duration,
    pub cooldown: Duration,
}

impl Default for PasswordResetConfig {
    fn default() -> Self {
        Self {
            token_ttl: Duration::from_secs(DEFAULT_PASSWORD_RESET_TTL_SECS),
            cooldown: Duration::from_secs(DEFAULT_PASSWORD_RESET_COOLDOWN_SECS),
        }
    }
}

#[derive(Clone, Debug)]
pub struct EmailVerificationConfig {
    pub token_ttl: Duration,
    pub cooldown: Duration,
}

impl Default for EmailVerificationConfig {
    fn default() -> Self {
        Self {
            token_ttl: Duration::from_secs(DEFAULT_EMAIL_VERIFICATION_TTL_SECS),
            cooldown: Duration::from_secs(DEFAULT_EMAIL_VERIFICATION_COOLDOWN_SECS),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SmtpTls {
    None,
    StartTls,
    Tls,
}

#[derive(Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub tls: SmtpTls,
    pub username: Option<String>,
    pub password: Option<String>,
    pub from: String,
}

impl fmt::Debug for SmtpConfig {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("SmtpConfig")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("tls", &self.tls)
            .field("username", &self.username.as_ref().map(|_| "<redacted>"))
            .field("password", &self.password.as_ref().map(|_| "<redacted>"))
            .field("from", &self.from)
            .finish()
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
    pub trusted_proxies: TrustedProxies,
    pub password_reset: PasswordResetConfig,
    pub email_verification: EmailVerificationConfig,
    pub smtp: Option<SmtpConfig>,
    pub metrics_bind_addr: Option<SocketAddr>,
}

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("{0} must be set")]
    Missing(&'static str),
    #[error("{name} is invalid: {value}")]
    Invalid { name: &'static str, value: String },
    #[error("SMTP_USERNAME and SMTP_PASSWORD must be set together")]
    SmtpCredentialsPair,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|name| env::var(name))
    }

    pub fn from_lookup<F>(lookup: F) -> Result<Self, ConfigError>
    where
        F: Fn(&str) -> Result<String, VarError>,
    {
        let bind_addr =
            optional_string(&lookup, "BIND_ADDR")?.unwrap_or_else(|| "127.0.0.1:3000".to_owned());
        let bind_addr = bind_addr.parse().map_err(|_| ConfigError::Invalid {
            name: "BIND_ADDR",
            value: bind_addr,
        })?;

        let database_url = optional_string(&lookup, "DATABASE_URL")?
            .ok_or(ConfigError::Missing("DATABASE_URL"))?;
        if database_url.trim().is_empty() {
            return Err(ConfigError::Missing("DATABASE_URL"));
        }

        let app_origin = optional_string(&lookup, "APP_ORIGIN")?
            .unwrap_or_else(|| "http://localhost:5173".to_owned());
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

        let cookie_secure =
            optional_string(&lookup, "COOKIE_SECURE")?.unwrap_or_else(|| "true".to_owned());
        let cookie_secure = cookie_secure.parse().map_err(|_| ConfigError::Invalid {
            name: "COOKIE_SECURE",
            value: cookie_secure,
        })?;
        let log_filter = optional_string(&lookup, "LOG_FILTER")?
            .unwrap_or_else(|| DEFAULT_LOG_FILTER.to_owned());

        let session_idle_timeout = parse_timeout(
            &lookup,
            "SESSION_IDLE_TIMEOUT_SECS",
            DEFAULT_SESSION_IDLE_TIMEOUT_SECS,
        )?;
        let session_absolute_timeout = parse_timeout(
            &lookup,
            "SESSION_ABSOLUTE_TIMEOUT_SECS",
            DEFAULT_SESSION_ABSOLUTE_TIMEOUT_SECS,
        )?;
        let metrics_bind_addr = parse_metrics_bind_addr(&lookup)?;

        let throttle = ThrottleConfig {
            auth_ip_max_requests: parse_positive_u32(
                &lookup,
                "AUTH_IP_MAX_REQUESTS",
                DEFAULT_AUTH_IP_MAX_REQUESTS,
            )?,
            auth_ip_window: parse_timeout(
                &lookup,
                "AUTH_IP_WINDOW_SECS",
                DEFAULT_AUTH_IP_WINDOW_SECS,
            )?,
            login_max_failures: parse_positive_u32(
                &lookup,
                "LOGIN_MAX_FAILURES",
                DEFAULT_LOGIN_MAX_FAILURES,
            )?,
            login_lockout: parse_timeout(
                &lookup,
                "LOGIN_LOCKOUT_SECS",
                DEFAULT_LOGIN_LOCKOUT_SECS,
            )?,
        };

        let trusted_proxies = parse_trusted_proxies(&lookup)?;

        let password_reset = PasswordResetConfig {
            token_ttl: parse_timeout(
                &lookup,
                "PASSWORD_RESET_TTL_SECS",
                DEFAULT_PASSWORD_RESET_TTL_SECS,
            )?,
            cooldown: parse_timeout(
                &lookup,
                "PASSWORD_RESET_COOLDOWN_SECS",
                DEFAULT_PASSWORD_RESET_COOLDOWN_SECS,
            )?,
        };

        let email_verification = EmailVerificationConfig {
            token_ttl: parse_timeout(
                &lookup,
                "EMAIL_VERIFICATION_TTL_SECS",
                DEFAULT_EMAIL_VERIFICATION_TTL_SECS,
            )?,
            cooldown: parse_timeout(
                &lookup,
                "EMAIL_VERIFICATION_COOLDOWN_SECS",
                DEFAULT_EMAIL_VERIFICATION_COOLDOWN_SECS,
            )?,
        };

        let smtp = parse_smtp(&lookup)?;

        Ok(Self {
            bind_addr,
            database_url,
            app_origin,
            cookie_secure,
            log_filter,
            session_idle_timeout,
            session_absolute_timeout,
            throttle,
            trusted_proxies,
            password_reset,
            email_verification,
            smtp,
            metrics_bind_addr,
        })
    }
}

fn optional_string<F>(lookup: &F, name: &'static str) -> Result<Option<String>, ConfigError>
where
    F: Fn(&str) -> Result<String, VarError>,
{
    match lookup(name) {
        Ok(value) if value.is_empty() => Ok(None),
        Ok(value) => Ok(Some(value)),
        Err(VarError::NotPresent) => Ok(None),
        Err(VarError::NotUnicode(_)) => Err(ConfigError::Invalid {
            name,
            value: "<non-unicode>".to_owned(),
        }),
    }
}

fn parse_positive_u32<F>(lookup: &F, name: &'static str, default: u32) -> Result<u32, ConfigError>
where
    F: Fn(&str) -> Result<String, VarError>,
{
    let raw = optional_string(lookup, name)?.unwrap_or_else(|| default.to_string());
    let value: u32 = raw.parse().map_err(|_| ConfigError::Invalid {
        name,
        value: raw.clone(),
    })?;
    if value == 0 {
        return Err(ConfigError::Invalid { name, value: raw });
    }
    Ok(value)
}

fn parse_timeout<F>(
    lookup: &F,
    name: &'static str,
    default_secs: u64,
) -> Result<Duration, ConfigError>
where
    F: Fn(&str) -> Result<String, VarError>,
{
    let raw = optional_string(lookup, name)?.unwrap_or_else(|| default_secs.to_string());
    let secs: u64 = raw.parse().map_err(|_| ConfigError::Invalid {
        name,
        value: raw.clone(),
    })?;
    if secs == 0 {
        return Err(ConfigError::Invalid { name, value: raw });
    }
    Ok(Duration::from_secs(secs))
}

fn parse_metrics_bind_addr<F>(lookup: &F) -> Result<Option<SocketAddr>, ConfigError>
where
    F: Fn(&str) -> Result<String, VarError>,
{
    let Some(value) = optional_string(lookup, "METRICS_BIND_ADDR")? else {
        return Ok(None);
    };
    value.parse().map(Some).map_err(|_| ConfigError::Invalid {
        name: "METRICS_BIND_ADDR",
        value,
    })
}

fn parse_trusted_proxies<F>(lookup: &F) -> Result<TrustedProxies, ConfigError>
where
    F: Fn(&str) -> Result<String, VarError>,
{
    let Some(raw) = optional_string(lookup, "TRUSTED_PROXIES")? else {
        return Ok(TrustedProxies::default());
    };
    raw.parse().map_err(|_| ConfigError::Invalid {
        name: "TRUSTED_PROXIES",
        value: raw,
    })
}

fn parse_smtp<F>(lookup: &F) -> Result<Option<SmtpConfig>, ConfigError>
where
    F: Fn(&str) -> Result<String, VarError>,
{
    let host = optional_string(lookup, "SMTP_HOST")?;
    let port = optional_string(lookup, "SMTP_PORT")?;
    let tls = optional_string(lookup, "SMTP_TLS")?;
    let username = optional_string(lookup, "SMTP_USERNAME")?;
    let password = optional_string(lookup, "SMTP_PASSWORD")?;
    let from = optional_string(lookup, "SMTP_FROM")?;

    let configured = host.is_some()
        || port.is_some()
        || tls.is_some()
        || username.is_some()
        || password.is_some()
        || from.is_some();
    if !configured {
        return Ok(None);
    }

    let host = host.ok_or(ConfigError::Missing("SMTP_HOST"))?;
    if host.trim().is_empty()
        || host
            .chars()
            .any(|character| character.is_whitespace() || character.is_control())
    {
        return Err(ConfigError::Invalid {
            name: "SMTP_HOST",
            value: host,
        });
    }

    let port = match port {
        Some(raw) => {
            let value: u16 = raw.parse().map_err(|_| ConfigError::Invalid {
                name: "SMTP_PORT",
                value: raw.clone(),
            })?;
            if value == 0 {
                return Err(ConfigError::Invalid {
                    name: "SMTP_PORT",
                    value: raw,
                });
            }
            value
        }
        None => DEFAULT_SMTP_PORT,
    };

    let tls = match tls.as_deref() {
        None => parse_tls(DEFAULT_SMTP_TLS)?,
        Some(raw) => parse_tls(raw)?,
    };

    if matches!(tls, SmtpTls::StartTls | SmtpTls::Tls)
        && lettre::transport::smtp::client::TlsParameters::new(host.clone()).is_err()
    {
        return Err(ConfigError::Invalid {
            name: "SMTP_HOST",
            value: host,
        });
    }

    let credentials = match (username, password) {
        (Some(username), Some(password)) => Some((username, password)),
        (None, None) => None,
        _ => return Err(ConfigError::SmtpCredentialsPair),
    };

    let from = from.ok_or(ConfigError::Missing("SMTP_FROM"))?;
    if from.chars().any(char::is_control) || from.parse::<lettre::message::Mailbox>().is_err() {
        return Err(ConfigError::Invalid {
            name: "SMTP_FROM",
            value: from,
        });
    }

    Ok(Some(SmtpConfig {
        host,
        port,
        tls,
        username: credentials.as_ref().map(|(username, _)| username.clone()),
        password: credentials.map(|(_, password)| password),
        from,
    }))
}

fn parse_tls(raw: &str) -> Result<SmtpTls, ConfigError> {
    match raw.to_ascii_lowercase().as_str() {
        "none" => Ok(SmtpTls::None),
        "starttls" => Ok(SmtpTls::StartTls),
        "tls" => Ok(SmtpTls::Tls),
        _ => Err(ConfigError::Invalid {
            name: "SMTP_TLS",
            value: raw.to_owned(),
        }),
    }
}
