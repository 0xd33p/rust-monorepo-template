use prometheus::{IntCounterVec, Registry, register_int_counter_vec_with_registry};

use super::telemetry::AuthEvent;

pub(super) struct AuthMetrics {
    events: IntCounterVec,
}

impl AuthMetrics {
    pub(super) fn new(registry: &Registry) -> Result<Self, prometheus::Error> {
        let events = register_int_counter_vec_with_registry!(
            "auth_events_total",
            "Authentication events by fixed event name.",
            &["event"],
            registry
        )?;
        for event in AuthEvent::ALL {
            events.with_label_values(&[event.as_str()]).inc_by(0);
        }
        Ok(Self { events })
    }

    pub(super) fn record(&self, event: AuthEvent) {
        self.events.with_label_values(&[event.as_str()]).inc();
    }

    pub(super) fn count(&self, event: AuthEvent) -> u64 {
        self.events.with_label_values(&[event.as_str()]).get()
    }
}
