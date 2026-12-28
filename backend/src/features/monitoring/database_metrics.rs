use std::{collections::BTreeMap, time::Duration};

use prometheus::{
    HistogramVec, IntCounterVec, Registry, proto, register_histogram_vec_with_registry,
    register_int_counter_vec_with_registry,
};

use super::{buckets::Buckets, telemetry::DatabaseOperation};

pub(super) struct DatabaseMetrics {
    duration_seconds: HistogramVec,
    errors_total: IntCounterVec,
}

impl DatabaseMetrics {
    pub(super) fn new(registry: &Registry) -> Result<Self, prometheus::Error> {
        let duration_seconds = register_histogram_vec_with_registry!(
            "database_operation_duration_seconds",
            "Database operation duration in seconds.",
            &["operation"],
            registry
        )?;
        let errors_total = register_int_counter_vec_with_registry!(
            "database_operation_errors_total",
            "Total number of failed database operations.",
            &["operation"],
            registry
        )?;
        let metrics = Self {
            duration_seconds,
            errors_total,
        };
        for operation in DatabaseOperation::ALL {
            let labels = [operation.as_str()];
            let _ = metrics.duration_seconds.with_label_values(&labels);
            metrics.errors_total.with_label_values(&labels).inc_by(0);
        }
        Ok(metrics)
    }

    pub(super) fn observe(&self, operation: DatabaseOperation, duration: Duration, error: bool) {
        let labels = [operation.as_str()];
        self.duration_seconds
            .with_label_values(&labels)
            .observe(duration.as_secs_f64());
        if error {
            self.errors_total.with_label_values(&labels).inc();
        }
    }
}

pub(super) struct DatabaseOperationSnapshot {
    pub operation: DatabaseOperation,
    pub requests: u64,
    pub errors: u64,
    pub buckets: Buckets,
}

pub(super) fn database_operations(registry: &Registry) -> Vec<DatabaseOperationSnapshot> {
    let mut operations: BTreeMap<DatabaseOperation, DatabaseOperationSnapshot> =
        DatabaseOperation::ALL
            .into_iter()
            .map(|operation| (operation, empty_snapshot(operation)))
            .collect();

    for family in registry.gather() {
        match family.name() {
            "database_operation_duration_seconds" => {
                for metric in family.get_metric() {
                    let Some(operation) = operation_label(metric) else {
                        continue;
                    };
                    let histogram = metric.get_histogram();
                    let snapshot = operations
                        .entry(operation)
                        .or_insert_with(|| empty_snapshot(operation));
                    snapshot.requests = snapshot
                        .requests
                        .saturating_add(histogram.get_sample_count());
                    snapshot.buckets.add(histogram);
                }
            }
            "database_operation_errors_total" => {
                for metric in family.get_metric() {
                    let Some(operation) = operation_label(metric) else {
                        continue;
                    };
                    let errors = metric.get_counter().get_value().max(0.0).round() as u64;
                    let snapshot = operations
                        .entry(operation)
                        .or_insert_with(|| empty_snapshot(operation));
                    snapshot.errors = snapshot.errors.saturating_add(errors);
                }
            }
            _ => {}
        }
    }

    let mut snapshots: Vec<DatabaseOperationSnapshot> = operations.into_values().collect();
    snapshots.sort_by(|left, right| {
        right
            .requests
            .cmp(&left.requests)
            .then_with(|| left.operation.as_str().cmp(right.operation.as_str()))
    });
    snapshots
}

fn empty_snapshot(operation: DatabaseOperation) -> DatabaseOperationSnapshot {
    DatabaseOperationSnapshot {
        operation,
        requests: 0,
        errors: 0,
        buckets: Buckets::default(),
    }
}

fn operation_label(metric: &proto::Metric) -> Option<DatabaseOperation> {
    metric
        .get_label()
        .iter()
        .find(|label| label.name() == "operation")
        .and_then(|label| DatabaseOperation::from_label(label.value()))
}
