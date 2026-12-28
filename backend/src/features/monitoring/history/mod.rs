mod clock;

use std::{collections::VecDeque, sync::Arc, time::Duration};

use chrono::{DateTime, Duration as ChronoDuration, Utc};

pub use clock::{Clock, ManualClock, SystemClock};

use super::{
    buckets::Buckets,
    resources::{PoolSample, ProcessSample},
    snapshot::HttpRaw,
};

pub const DEFAULT_SAMPLE_INTERVAL: Duration = Duration::from_secs(5);
pub const DEFAULT_HISTORY_CAPACITY: usize = 720;

#[derive(Clone)]
pub struct HistoryConfig {
    pub interval: Duration,
    pub capacity: usize,
    pub clock: Arc<dyn Clock>,
}

impl Default for HistoryConfig {
    fn default() -> Self {
        Self {
            interval: DEFAULT_SAMPLE_INTERVAL,
            capacity: DEFAULT_HISTORY_CAPACITY,
            clock: Arc::new(SystemClock),
        }
    }
}

impl HistoryConfig {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_interval(mut self, interval: Duration) -> Self {
        self.interval = interval;
        self
    }

    pub fn with_capacity(mut self, capacity: usize) -> Self {
        self.capacity = capacity;
        self
    }

    pub fn with_clock(mut self, clock: Arc<dyn Clock>) -> Self {
        self.clock = clock;
        self
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HistoryWindow {
    FiveMinutes,
    FifteenMinutes,
    OneHour,
}

impl HistoryWindow {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "5m" => Some(Self::FiveMinutes),
            "15m" => Some(Self::FifteenMinutes),
            "1h" => Some(Self::OneHour),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::FiveMinutes => "5m",
            Self::FifteenMinutes => "15m",
            Self::OneHour => "1h",
        }
    }

    pub fn duration(self) -> ChronoDuration {
        match self {
            Self::FiveMinutes => ChronoDuration::minutes(5),
            Self::FifteenMinutes => ChronoDuration::minutes(15),
            Self::OneHour => ChronoDuration::hours(1),
        }
    }

    pub(super) fn seconds(self) -> f64 {
        self.duration().num_seconds() as f64
    }
}

#[derive(Clone)]
pub(super) struct Sample {
    pub timestamp: DateTime<Utc>,
    pub elapsed_seconds: f64,
    pub requests: u64,
    pub count_429: u64,
    pub count_5xx: u64,
    pub buckets: Buckets,
    pub in_flight: u64,
    pub process: ProcessSample,
    pub pool: Option<PoolSample>,
}

impl Sample {
    pub(super) fn request_rate(&self) -> f64 {
        if self.elapsed_seconds > 0.0 {
            self.requests as f64 / self.elapsed_seconds
        } else {
            0.0
        }
    }

    pub(super) fn rate_5xx(&self) -> f64 {
        ratio(self.count_5xx, self.requests)
    }

    pub(super) fn pool_utilization(&self) -> Option<f64> {
        self.pool
            .and_then(|pool| (pool.max > 0).then_some(pool.active as f64 / pool.max as f64))
    }
}

pub(super) struct WindowView {
    pub points: Vec<Sample>,
    pub requests: u64,
    pub count_429: u64,
    pub count_5xx: u64,
    pub buckets: Buckets,
    pub in_flight: u64,
}

struct Baseline {
    timestamp: DateTime<Utc>,
    raw: HttpRaw,
}

pub(super) struct History {
    capacity: usize,
    points: VecDeque<Sample>,
    baseline: Option<Baseline>,
}

impl History {
    pub(super) fn new(capacity: usize) -> Self {
        Self {
            capacity: capacity.max(1),
            points: VecDeque::new(),
            baseline: None,
        }
    }

    pub(super) fn record(
        &mut self,
        raw: HttpRaw,
        process: ProcessSample,
        pool: Option<PoolSample>,
        uptime_seconds: f64,
        now: DateTime<Utc>,
    ) {
        let (elapsed_seconds, requests, count_429, count_5xx, buckets) = match &self.baseline {
            Some(baseline) => {
                let elapsed = (now - baseline.timestamp).num_milliseconds().max(0) as f64 / 1000.0;
                (
                    elapsed,
                    raw.requests_total
                        .saturating_sub(baseline.raw.requests_total),
                    raw.count_429.saturating_sub(baseline.raw.count_429),
                    raw.count_5xx.saturating_sub(baseline.raw.count_5xx),
                    raw.buckets.delta(&baseline.raw.buckets),
                )
            }
            None => (
                uptime_seconds.max(0.0),
                raw.requests_total,
                raw.count_429,
                raw.count_5xx,
                raw.buckets.clone(),
            ),
        };
        let sample = Sample {
            timestamp: now,
            elapsed_seconds,
            requests,
            count_429,
            count_5xx,
            buckets,
            in_flight: raw.in_flight,
            process,
            pool,
        };
        if self.points.len() == self.capacity {
            self.points.pop_front();
        }
        self.points.push_back(sample);
        self.baseline = Some(Baseline {
            timestamp: now,
            raw,
        });
    }

    pub(super) fn window(&self, window: HistoryWindow, now: DateTime<Utc>) -> WindowView {
        let cutoff = now - window.duration();
        let points: Vec<Sample> = self
            .points
            .iter()
            .filter(|sample| sample.timestamp >= cutoff && sample.timestamp <= now)
            .cloned()
            .collect();
        let mut requests = 0u64;
        let mut count_429 = 0u64;
        let mut count_5xx = 0u64;
        let mut buckets = Buckets::default();
        for point in &points {
            requests = requests.saturating_add(point.requests);
            count_429 = count_429.saturating_add(point.count_429);
            count_5xx = count_5xx.saturating_add(point.count_5xx);
            buckets.add_cumulative(&point.buckets);
        }
        let in_flight = points.last().map_or(0, |point| point.in_flight);
        WindowView {
            points,
            requests,
            count_429,
            count_5xx,
            buckets,
            in_flight,
        }
    }
}

pub(super) fn ratio(part: u64, total: u64) -> f64 {
    if total == 0 {
        0.0
    } else {
        part as f64 / total as f64
    }
}
