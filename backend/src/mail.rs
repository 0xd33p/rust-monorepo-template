use std::{future::Future, pin::Pin};

use lettre::{
    AsyncSmtpTransport, AsyncTransport, Tokio1Executor,
    message::{Mailbox, Message, header::ContentType},
    transport::smtp::authentication::Credentials,
};

use crate::config::{ConfigError, SmtpConfig, SmtpTls};

#[derive(Clone, Debug)]
pub struct MailMessage {
    pub to: String,
    pub subject: String,
    pub body: String,
}

#[derive(Debug, thiserror::Error)]
#[error("mail delivery failed")]
pub struct MailError;

pub trait MailSender: Send + Sync {
    fn send<'a>(
        &'a self,
        message: MailMessage,
    ) -> Pin<Box<dyn Future<Output = Result<(), MailError>> + Send + 'a>>;
}

pub struct SmtpMailer {
    from: Mailbox,
    transport: AsyncSmtpTransport<Tokio1Executor>,
}

impl SmtpMailer {
    pub fn new(config: &SmtpConfig) -> Result<Self, ConfigError> {
        let from = config
            .from
            .parse::<Mailbox>()
            .map_err(|_| ConfigError::Invalid {
                name: "SMTP_FROM",
                value: config.from.clone(),
            })?;
        let builder = match config.tls {
            SmtpTls::None => {
                AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(config.host.clone())
            }
            SmtpTls::StartTls => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&config.host)
                .map_err(|_| ConfigError::Invalid {
                    name: "SMTP_HOST",
                    value: config.host.clone(),
                })?,
            SmtpTls::Tls => {
                AsyncSmtpTransport::<Tokio1Executor>::relay(&config.host).map_err(|_| {
                    ConfigError::Invalid {
                        name: "SMTP_HOST",
                        value: config.host.clone(),
                    }
                })?
            }
        }
        .port(config.port);
        let builder = match (&config.username, &config.password) {
            (Some(username), Some(password)) => {
                builder.credentials(Credentials::new(username.clone(), password.clone()))
            }
            _ => builder,
        };
        Ok(Self {
            from,
            transport: builder.build(),
        })
    }
}

impl MailSender for SmtpMailer {
    fn send<'a>(
        &'a self,
        message: MailMessage,
    ) -> Pin<Box<dyn Future<Output = Result<(), MailError>> + Send + 'a>> {
        Box::pin(async move {
            let to = message.to.parse::<Mailbox>().map_err(|_| MailError)?;
            let email = Message::builder()
                .from(self.from.clone())
                .to(to)
                .subject(message.subject)
                .header(ContentType::TEXT_PLAIN)
                .body(message.body)
                .map_err(|_| MailError)?;
            self.transport
                .send(email)
                .await
                .map(|_| ())
                .map_err(|_| MailError)
        })
    }
}
