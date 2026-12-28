use std::collections::BTreeMap;

use prometheus::{Registry, proto};

use super::http::UNMATCHED_ROUTE;

pub(super) struct HttpSnapshot {
    pub requests_total: u64,
    pub count_429: u64,
    pub count_5xx: u64,
    pub p50_seconds: f64,
    pub p95_seconds: f64,
    pub p99_seconds: f64,
    pub in_flight: u64,
    pub endpoints: Vec<EndpointSnapshot>,
}

pub(super) struct EndpointSnapshot {
    pub method: String,
    pub route: String,
    pub requests: u64,
    pub count_429: u64,
    pub count_5xx: u64,
    pub p95_seconds: f64,
}

pub(super) fn http_snapshot(registry: &Registry) -> HttpSnapshot {
    let families = registry.gather();
    let mut requests_total = 0u64;
    let mut count_429 = 0u64;
    let mut count_5xx = 0u64;
    let mut in_flight = 0.0f64;
    let mut total_buckets = Buckets::default();
    let mut endpoints: BTreeMap<(String, String), EndpointAccumulator> = BTreeMap::new();

    for family in &families {
        match family.name() {
            "http_requests_total" => {
                for metric in family.get_metric() {
                    let labels = labels_of(metric);
                    let (method, route) = route_labels(&labels);
                    let status = labels.get("status").copied().unwrap_or("0");
                    let value = metric.get_counter().get_value().max(0.0).round() as u64;
                    let endpoint = endpoints
                        .entry((method.to_owned(), route.to_owned()))
                        .or_default();
                    endpoint.requests += value;
                    requests_total += value;
                    if status == "429" {
                        endpoint.count_429 += value;
                        count_429 += value;
                    }
                    if status.starts_with('5') {
                        endpoint.count_5xx += value;
                        count_5xx += value;
                    }
                }
            }
            "http_request_duration_seconds" => {
                for metric in family.get_metric() {
                    let labels = labels_of(metric);
                    let (method, route) = route_labels(&labels);
                    let histogram = metric.get_histogram();
                    endpoints
                        .entry((method.to_owned(), route.to_owned()))
                        .or_default()
                        .buckets
                        .add(histogram);
                    total_buckets.add(histogram);
                }
            }
            "http_requests_in_flight" => {
                for metric in family.get_metric() {
                    in_flight += metric.get_gauge().get_value();
                }
            }
            _ => {}
        }
    }

    let mut endpoints: Vec<EndpointSnapshot> = endpoints
        .into_iter()
        .map(|((method, route), accumulator)| EndpointSnapshot {
            method,
            route,
            requests: accumulator.requests,
            count_429: accumulator.count_429,
            count_5xx: accumulator.count_5xx,
            p95_seconds: accumulator.buckets.quantile(0.95),
        })
        .collect();
    endpoints.sort_by(|left, right| {
        right
            .requests
            .cmp(&left.requests)
            .then_with(|| left.route.cmp(&right.route))
            .then_with(|| left.method.cmp(&right.method))
    });

    HttpSnapshot {
        requests_total,
        count_429,
        count_5xx,
        p50_seconds: total_buckets.quantile(0.50),
        p95_seconds: total_buckets.quantile(0.95),
        p99_seconds: total_buckets.quantile(0.99),
        in_flight: in_flight.max(0.0).round() as u64,
        endpoints,
    }
}

#[derive(Default)]
struct EndpointAccumulator {
    requests: u64,
    count_429: u64,
    count_5xx: u64,
    buckets: Buckets,
}

#[derive(Default)]
struct Buckets {
    upper_bounds: Vec<f64>,
    cumulative: Vec<u64>,
}

impl Buckets {
    fn add(&mut self, histogram: &proto::Histogram) {
        let buckets = histogram.get_bucket();
        if self.cumulative.is_empty() {
            self.upper_bounds = buckets.iter().map(proto::Bucket::upper_bound).collect();
            self.cumulative = vec![0; buckets.len()];
        }
        if self.cumulative.len() != buckets.len() {
            return;
        }
        for (index, bucket) in buckets.iter().enumerate() {
            self.cumulative[index] += bucket.cumulative_count();
        }
    }

    fn total(&self) -> u64 {
        self.cumulative.last().copied().unwrap_or(0)
    }

    fn quantile(&self, quantile: f64) -> f64 {
        let total = self.total();
        if total == 0 {
            return 0.0;
        }
        let rank = quantile * total as f64;
        if rank <= 0.0 {
            return 0.0;
        }
        let mut previous_upper = 0.0;
        let mut previous_cumulative = 0u64;
        for (upper, cumulative) in self
            .upper_bounds
            .iter()
            .copied()
            .zip(self.cumulative.iter().copied())
        {
            if cumulative as f64 >= rank {
                if !upper.is_finite() {
                    return previous_upper;
                }
                let in_bucket = cumulative.saturating_sub(previous_cumulative);
                if in_bucket == 0 {
                    return upper;
                }
                let fraction = (rank - previous_cumulative as f64) / in_bucket as f64;
                return previous_upper + (upper - previous_upper) * fraction;
            }
            previous_upper = upper;
            previous_cumulative = cumulative;
        }
        previous_upper
    }
}

fn labels_of(metric: &proto::Metric) -> BTreeMap<&str, &str> {
    metric
        .get_label()
        .iter()
        .map(|label| (label.name(), label.value()))
        .collect()
}

fn route_labels<'a>(labels: &'a BTreeMap<&str, &str>) -> (&'a str, &'a str) {
    (
        labels.get("method").copied().unwrap_or("OTHER"),
        labels.get("route").copied().unwrap_or(UNMATCHED_ROUTE),
    )
}
