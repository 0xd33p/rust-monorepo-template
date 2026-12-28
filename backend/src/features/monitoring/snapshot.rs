use std::collections::BTreeMap;

use prometheus::{Registry, proto};

use super::{buckets::Buckets, http::UNMATCHED_ROUTE};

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

pub(super) struct HttpRaw {
    pub requests_total: u64,
    pub count_429: u64,
    pub count_5xx: u64,
    pub in_flight: u64,
    pub buckets: Buckets,
}

pub(super) fn http_snapshot(registry: &Registry) -> HttpSnapshot {
    let state = http_state(registry);
    HttpSnapshot {
        requests_total: state.raw.requests_total,
        count_429: state.raw.count_429,
        count_5xx: state.raw.count_5xx,
        p50_seconds: state.raw.buckets.quantile(0.50),
        p95_seconds: state.raw.buckets.quantile(0.95),
        p99_seconds: state.raw.buckets.quantile(0.99),
        in_flight: state.raw.in_flight,
        endpoints: state.endpoints,
    }
}

pub(super) fn http_raw(registry: &Registry) -> HttpRaw {
    http_state(registry).raw
}

struct HttpState {
    raw: HttpRaw,
    endpoints: Vec<EndpointSnapshot>,
}

fn http_state(registry: &Registry) -> HttpState {
    let families = registry.gather();
    let mut raw = HttpRaw {
        requests_total: 0,
        count_429: 0,
        count_5xx: 0,
        in_flight: 0,
        buckets: Buckets::default(),
    };
    let mut in_flight = 0.0f64;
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
                    raw.requests_total += value;
                    if status == "429" {
                        endpoint.count_429 += value;
                        raw.count_429 += value;
                    }
                    if status.starts_with('5') {
                        endpoint.count_5xx += value;
                        raw.count_5xx += value;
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
                    raw.buckets.add(histogram);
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

    raw.in_flight = in_flight.max(0.0).round() as u64;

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

    HttpState { raw, endpoints }
}

#[derive(Default)]
struct EndpointAccumulator {
    requests: u64,
    count_429: u64,
    count_5xx: u64,
    buckets: Buckets,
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
