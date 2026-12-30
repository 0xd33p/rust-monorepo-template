use std::{collections::HashMap, env::VarError, time::Duration};

use app_backend::config::{
    Config, ConfigError, DEFAULT_PASSWORD_RESET_COOLDOWN_SECS, DEFAULT_PASSWORD_RESET_TTL_SECS,
    SmtpTls,
};

fn config_with(pairs: &[(&str, &str)]) -> Result<Config, ConfigError> {
    let mut values: HashMap<String, String> = HashMap::new();
    values.insert(
        "DATABASE_URL".to_owned(),
        "postgres://starter:starter@127.0.0.1:5432/starter".to_owned(),
    );
    for (name, value) in pairs {
        values.insert((*name).to_owned(), (*value).to_owned());
    }
    Config::from_lookup(|name| values.get(name).cloned().ok_or(VarError::NotPresent))
}

#[test]
fn absent_smtp_disables_mail_and_applies_password_reset_defaults() {
    let config = config_with(&[]).expect("config without SMTP");

    assert!(config.smtp.is_none());
    assert_eq!(
        config.password_reset.token_ttl,
        Duration::from_secs(DEFAULT_PASSWORD_RESET_TTL_SECS)
    );
    assert_eq!(
        config.password_reset.cooldown,
        Duration::from_secs(DEFAULT_PASSWORD_RESET_COOLDOWN_SECS)
    );
    assert_eq!(config.password_reset.token_ttl, Duration::from_secs(1800));
    assert_eq!(config.password_reset.cooldown, Duration::from_secs(60));
    assert_eq!(
        config.email_verification.token_ttl,
        Duration::from_secs(86400)
    );
    assert_eq!(config.email_verification.cooldown, Duration::from_secs(60));
}

#[test]
fn complete_mailpit_config_succeeds_with_safe_defaults() {
    let mailpit = config_with(&[
        ("SMTP_HOST", "127.0.0.1"),
        ("SMTP_PORT", "1025"),
        ("SMTP_TLS", "none"),
        ("SMTP_FROM", "no-reply@example.com"),
    ])
    .expect("mailpit SMTP config");
    let smtp = mailpit.smtp.expect("SMTP configured");
    assert_eq!(smtp.host, "127.0.0.1");
    assert_eq!(smtp.port, 1025);
    assert_eq!(smtp.tls, SmtpTls::None);
    assert_eq!(smtp.from, "no-reply@example.com");
    assert!(smtp.username.is_none());
    assert!(smtp.password.is_none());

    let defaults = config_with(&[
        ("SMTP_HOST", "smtp.example.com"),
        ("SMTP_FROM", "No Reply <no-reply@example.com>"),
    ])
    .expect("default SMTP config");
    let smtp = defaults.smtp.expect("SMTP configured");
    assert_eq!(smtp.port, 587);
    assert_eq!(smtp.tls, SmtpTls::StartTls);
}

#[test]
fn smtp_tls_modes_and_credentials_are_parsed_and_debug_redacts_credentials() {
    for (raw, expected) in [
        ("none", SmtpTls::None),
        ("starttls", SmtpTls::StartTls),
        ("tls", SmtpTls::Tls),
    ] {
        let config = config_with(&[
            ("SMTP_HOST", "smtp.example.com"),
            ("SMTP_TLS", raw),
            ("SMTP_USERNAME", "smtp-user"),
            ("SMTP_PASSWORD", "smtp-secret-password"),
            ("SMTP_FROM", "no-reply@example.com"),
        ])
        .expect("SMTP config");
        let smtp = config.smtp.as_ref().expect("SMTP configured");
        assert_eq!(smtp.tls, expected);
        assert_eq!(smtp.username.as_deref(), Some("smtp-user"));
        assert_eq!(smtp.password.as_deref(), Some("smtp-secret-password"));
        let rendered = format!("{config:?}");
        assert!(!rendered.contains("smtp-secret-password"));
        assert!(!rendered.contains("smtp-user"));
    }
}

#[test]
fn partial_smtp_config_fails_with_clear_errors() {
    assert!(matches!(
        config_with(&[("SMTP_HOST", "smtp.example.com")]),
        Err(ConfigError::Missing("SMTP_FROM"))
    ));
    assert!(matches!(
        config_with(&[("SMTP_FROM", "no-reply@example.com")]),
        Err(ConfigError::Missing("SMTP_HOST"))
    ));
    assert!(matches!(
        config_with(&[("SMTP_PORT", "1025")]),
        Err(ConfigError::Missing("SMTP_HOST"))
    ));

    for pairs in [
        [
            ("SMTP_HOST", "smtp.example.com"),
            ("SMTP_TLS", "none"),
            ("SMTP_FROM", "no-reply@example.com"),
            ("SMTP_USERNAME", "smtp-user"),
        ],
        [
            ("SMTP_HOST", "smtp.example.com"),
            ("SMTP_TLS", "none"),
            ("SMTP_FROM", "no-reply@example.com"),
            ("SMTP_PASSWORD", "smtp-secret-password"),
        ],
    ] {
        let error = config_with(&pairs).expect_err("mismatched credentials");
        assert!(matches!(error, ConfigError::SmtpCredentialsPair));
        let rendered = error.to_string();
        assert!(rendered.contains("SMTP_USERNAME"));
        assert!(rendered.contains("SMTP_PASSWORD"));
        assert!(!rendered.contains("smtp-secret-password"));
    }
}

#[test]
fn invalid_smtp_values_fail_with_clear_errors() {
    for port in ["abc", "0", "70000"] {
        let error = config_with(&[
            ("SMTP_HOST", "127.0.0.1"),
            ("SMTP_PORT", port),
            ("SMTP_TLS", "none"),
            ("SMTP_FROM", "no-reply@example.com"),
        ])
        .expect_err("invalid port");
        assert!(matches!(
            error,
            ConfigError::Invalid {
                name: "SMTP_PORT",
                ..
            }
        ));
        assert!(error.to_string().contains("SMTP_PORT"));
    }

    let error = config_with(&[
        ("SMTP_HOST", "127.0.0.1"),
        ("SMTP_TLS", "ssl"),
        ("SMTP_FROM", "no-reply@example.com"),
    ])
    .expect_err("invalid TLS mode");
    assert!(matches!(
        error,
        ConfigError::Invalid {
            name: "SMTP_TLS",
            ..
        }
    ));

    let error = config_with(&[
        ("SMTP_HOST", "127.0.0.1"),
        ("SMTP_TLS", "none"),
        ("SMTP_FROM", "not-an-email"),
    ])
    .expect_err("invalid from address");
    assert!(matches!(
        error,
        ConfigError::Invalid {
            name: "SMTP_FROM",
            ..
        }
    ));

    let error = config_with(&[
        ("SMTP_HOST", "bad host"),
        ("SMTP_TLS", "none"),
        ("SMTP_FROM", "no-reply@example.com"),
    ])
    .expect_err("invalid host");
    assert!(matches!(
        error,
        ConfigError::Invalid {
            name: "SMTP_HOST",
            ..
        }
    ));
}

#[test]
fn password_reset_ttl_and_cooldown_parse_and_reject_invalid_values() {
    let config = config_with(&[
        ("PASSWORD_RESET_TTL_SECS", "120"),
        ("PASSWORD_RESET_COOLDOWN_SECS", "15"),
    ])
    .expect("custom password reset config");
    assert_eq!(config.password_reset.token_ttl, Duration::from_secs(120));
    assert_eq!(config.password_reset.cooldown, Duration::from_secs(15));

    for (name, invalid) in [
        ("PASSWORD_RESET_TTL_SECS", "0"),
        ("PASSWORD_RESET_TTL_SECS", "abc"),
        ("PASSWORD_RESET_COOLDOWN_SECS", "0"),
        ("PASSWORD_RESET_COOLDOWN_SECS", "abc"),
    ] {
        let error = config_with(&[(name, invalid)]).expect_err("invalid reset duration");
        assert!(matches!(
            error,
            ConfigError::Invalid { name: error_name, .. } if error_name == name
        ));
        assert!(error.to_string().contains(name));
    }
}

#[test]
fn trusted_proxies_default_empty_and_parse_addresses_and_cidrs() {
    let default = config_with(&[]).expect("config without trusted proxies");
    assert!(default.trusted_proxies.is_empty());
    assert!(
        !default
            .trusted_proxies
            .contains("10.0.0.1".parse().expect("ip address"))
    );

    for raw in ["", "   "] {
        let config = config_with(&[("TRUSTED_PROXIES", raw)]).expect("empty trusted proxies");
        assert!(config.trusted_proxies.is_empty());
    }

    let config = config_with(&[(
        "TRUSTED_PROXIES",
        " 10.0.0.1 , 192.168.0.0/16, 2001:db8::1, 2001:db8:1::/48 ",
    )])
    .expect("valid trusted proxies");
    assert!(!config.trusted_proxies.is_empty());
    for accepted in ["10.0.0.1", "192.168.1.255", "2001:db8::1", "2001:db8:1::20"] {
        assert!(
            config
                .trusted_proxies
                .contains(accepted.parse().expect("ip address")),
            "{accepted}"
        );
    }
    for rejected in ["10.0.0.2", "192.169.0.1", "2001:db8::2", "2001:db8:2::1"] {
        assert!(
            !config
                .trusted_proxies
                .contains(rejected.parse().expect("ip address")),
            "{rejected}"
        );
    }

    let all = config_with(&[("TRUSTED_PROXIES", "0.0.0.0/0, ::/0")]).expect("all addresses");
    assert!(
        all.trusted_proxies
            .contains("203.0.113.9".parse().expect("ip address"))
    );
    assert!(
        all.trusted_proxies
            .contains("2001:db8::9".parse().expect("ip address"))
    );

    let mapped = config_with(&[("TRUSTED_PROXIES", "::ffff:10.0.0.0/104")]).expect("mapped CIDR");
    assert!(
        mapped
            .trusted_proxies
            .contains("10.0.0.5".parse().expect("ip address"))
    );
    assert!(
        mapped
            .trusted_proxies
            .contains("::ffff:10.0.0.5".parse().expect("ip address"))
    );
    assert!(
        !mapped
            .trusted_proxies
            .contains("11.0.0.1".parse().expect("ip address"))
    );

    let mapped_peer = config_with(&[("TRUSTED_PROXIES", "10.0.0.1")]).expect("mapped peer");
    assert!(
        mapped_peer
            .trusted_proxies
            .contains("::ffff:10.0.0.1".parse().expect("ip address"))
    );
}

#[test]
fn invalid_trusted_proxies_fail_with_the_setting_name() {
    for invalid in [
        "not-an-ip",
        "10.0.0.0/33",
        "2001:db8::/129",
        "10.0.0.0/",
        "10.0.0.0/abc",
        "10.0.0.1,,10.0.0.2",
        "10.0.0.1,",
        ",10.0.0.1",
        "10.0.0.1, 10.0.0.0/24, bad",
    ] {
        let error =
            config_with(&[("TRUSTED_PROXIES", invalid)]).expect_err("invalid trusted proxies");
        assert!(
            matches!(
                error,
                ConfigError::Invalid {
                    name: "TRUSTED_PROXIES",
                    ..
                }
            ),
            "{invalid}"
        );
        assert!(
            error.to_string().contains("TRUSTED_PROXIES"),
            "{invalid}: {error}"
        );
    }
}

#[test]
fn email_verification_ttl_and_cooldown_parse_and_reject_invalid_values() {
    let config = config_with(&[
        ("EMAIL_VERIFICATION_TTL_SECS", "7200"),
        ("EMAIL_VERIFICATION_COOLDOWN_SECS", "30"),
    ])
    .expect("custom email verification config");
    assert_eq!(
        config.email_verification.token_ttl,
        Duration::from_secs(7200)
    );
    assert_eq!(config.email_verification.cooldown, Duration::from_secs(30));

    for (name, invalid) in [
        ("EMAIL_VERIFICATION_TTL_SECS", "0"),
        ("EMAIL_VERIFICATION_TTL_SECS", "abc"),
        ("EMAIL_VERIFICATION_COOLDOWN_SECS", "0"),
        ("EMAIL_VERIFICATION_COOLDOWN_SECS", "abc"),
    ] {
        let error = config_with(&[(name, invalid)]).expect_err("invalid verification duration");
        assert!(matches!(
            error,
            ConfigError::Invalid { name: error_name, .. } if error_name == name
        ));
        assert!(error.to_string().contains(name));
    }
}
