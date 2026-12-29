use std::{
    future::Future,
    pin::Pin,
    sync::{Arc, Mutex},
    time::Duration,
};

use app_backend::mail::{MailError, MailMessage, MailSender};

#[derive(Clone, Default)]
pub struct CaptureMailer {
    inner: Arc<Mutex<CaptureState>>,
}

#[derive(Default)]
struct CaptureState {
    messages: Vec<MailMessage>,
    attempts: usize,
    failing: bool,
}

impl CaptureMailer {
    pub fn failing() -> Self {
        let mailer = Self::default();
        mailer.set_failing(true);
        mailer
    }

    pub fn set_failing(&self, failing: bool) {
        self.inner.lock().expect("mailer lock").failing = failing;
    }

    pub fn messages(&self) -> Vec<MailMessage> {
        self.inner.lock().expect("mailer lock").messages.clone()
    }

    pub fn attempts(&self) -> usize {
        self.inner.lock().expect("mailer lock").attempts
    }

    pub fn messages_matching(&self, matches: impl Fn(&MailMessage) -> bool) -> Vec<MailMessage> {
        self.messages()
            .into_iter()
            .filter(|message| matches(message))
            .collect()
    }

    pub async fn wait_for_matches(
        &self,
        matches: impl Fn(&MailMessage) -> bool,
        expected: usize,
    ) -> Vec<MailMessage> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
        loop {
            let messages = self.messages_matching(&matches);
            if messages.len() >= expected {
                return messages;
            }
            assert!(
                tokio::time::Instant::now() < deadline,
                "expected at least {expected} matching messages, saw {}",
                messages.len()
            );
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    pub fn is_reset_message(message: &MailMessage) -> bool {
        message.body.contains("/reset-password#token=")
    }

    pub fn is_verification_message(message: &MailMessage) -> bool {
        message.body.contains("/verify-email#token=")
    }

    pub async fn wait_for_reset_matches(&self, expected: usize) -> Vec<MailMessage> {
        self.wait_for_matches(Self::is_reset_message, expected)
            .await
    }

    pub async fn wait_for_attempts(&self, expected: usize) {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
        loop {
            if self.attempts() >= expected {
                return;
            }
            assert!(
                tokio::time::Instant::now() < deadline,
                "expected at least {expected} mail attempts, saw {}",
                self.attempts()
            );
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }

    pub async fn wait_for_messages(&self, expected: usize) -> Vec<MailMessage> {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(2);
        loop {
            let messages = self.messages();
            if messages.len() >= expected {
                return messages;
            }
            assert!(
                tokio::time::Instant::now() < deadline,
                "expected at least {expected} messages, saw {}",
                messages.len()
            );
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }
}

impl MailSender for CaptureMailer {
    fn send<'a>(
        &'a self,
        message: MailMessage,
    ) -> Pin<Box<dyn Future<Output = Result<(), MailError>> + Send + 'a>> {
        Box::pin(async move {
            let mut state = self.inner.lock().expect("mailer lock");
            state.attempts += 1;
            if state.failing {
                return Err(MailError);
            }
            state.messages.push(message);
            Ok(())
        })
    }
}
