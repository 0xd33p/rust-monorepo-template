use std::{sync::Mutex, time::Instant};

use prometheus::{GaugeVec, Registry};
use sqlx::PgPool;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct ProcessSample {
    pub cpu_ratio: Option<f64>,
    pub resident_memory_bytes: Option<u64>,
    pub threads: Option<u64>,
    pub open_fds: Option<u64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) struct PoolSample {
    pub size: u64,
    pub idle: u64,
    pub active: u64,
    pub max: u64,
}

impl PoolSample {
    pub(super) fn from_pool(pool: &PgPool) -> Self {
        let size = u64::from(pool.size());
        let idle = (pool.num_idle() as u64).min(size);
        let active = size.saturating_sub(idle);
        let max = u64::from(pool.options().get_max_connections());
        Self {
            size,
            idle,
            active,
            max,
        }
    }

    pub(super) fn utilization(self) -> Option<f64> {
        (self.max > 0).then_some(self.active as f64 / self.max as f64)
    }
}

#[derive(Clone, Copy, Debug)]
pub(super) struct ResourcesSnapshot {
    pub process: ProcessSample,
    pub pool: Option<PoolSample>,
}

pub(super) enum ProcessSource {
    Live(ProcessSampler),
    Fixed(ProcessSample),
}

impl ProcessSource {
    pub(super) fn sample(&self) -> ProcessSample {
        match self {
            Self::Live(sampler) => sampler.sample(),
            Self::Fixed(sample) => *sample,
        }
    }
}

pub(super) struct ProcessSampler {
    previous: Mutex<Option<CpuPoint>>,
}

#[derive(Clone, Copy)]
struct CpuPoint {
    at: Instant,
    cpu_ns: u64,
}

impl ProcessSampler {
    pub(super) fn new() -> Self {
        Self {
            previous: Mutex::new(None),
        }
    }

    fn sample(&self) -> ProcessSample {
        let raw = read_platform();
        let cpu_ratio = raw.cpu_ns.map(|cpu_ns| self.cpu_ratio(cpu_ns));
        ProcessSample {
            cpu_ratio,
            resident_memory_bytes: raw.resident_memory_bytes,
            threads: raw.threads,
            open_fds: raw.open_fds,
        }
    }

    fn cpu_ratio(&self, cpu_ns: u64) -> f64 {
        let now = Instant::now();
        let mut previous = self
            .previous
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let ratio = match *previous {
            Some(previous) => {
                let elapsed = now.saturating_duration_since(previous.at).as_secs_f64();
                let cpu_seconds = cpu_ns.saturating_sub(previous.cpu_ns) as f64 / 1_000_000_000.0;
                if elapsed > 0.0 {
                    cpu_seconds / elapsed
                } else {
                    0.0
                }
            }
            None => 0.0,
        };
        *previous = Some(CpuPoint { at: now, cpu_ns });
        ratio.max(0.0)
    }
}

#[derive(Default)]
struct RawProcess {
    cpu_ns: Option<u64>,
    resident_memory_bytes: Option<u64>,
    threads: Option<u64>,
    open_fds: Option<u64>,
}

#[cfg(target_os = "linux")]
fn read_platform() -> RawProcess {
    let cpu_ns = std::fs::read_to_string("/proc/self/schedstat")
        .ok()
        .and_then(|text| text.split_whitespace().next()?.parse().ok());
    let status = std::fs::read_to_string("/proc/self/status").ok();
    let threads = status
        .as_deref()
        .and_then(|text| status_field(text, "Threads"))
        .and_then(|value| value.parse().ok());
    let resident_memory_bytes = status
        .as_deref()
        .and_then(|text| status_field(text, "VmRSS"))
        .and_then(|value| value.split_whitespace().next())
        .and_then(|value| value.parse::<u64>().ok())
        .map(|kilobytes| kilobytes * 1024);
    let open_fds = std::fs::read_dir("/proc/self/fd")
        .ok()
        .map(|entries| entries.filter_map(Result::ok).count() as u64);
    RawProcess {
        cpu_ns,
        resident_memory_bytes,
        threads,
        open_fds,
    }
}

#[cfg(target_os = "linux")]
fn status_field<'a>(status: &'a str, key: &str) -> Option<&'a str> {
    status.lines().find_map(|line| {
        let (name, value) = line.split_once(':')?;
        (name == key).then_some(value.trim())
    })
}

#[cfg(not(target_os = "linux"))]
fn read_platform() -> RawProcess {
    RawProcess::default()
}

pub(super) fn register_optional_gauge(
    name: &str,
    help: &str,
    registry: &Registry,
) -> Result<Option<GaugeVec>, prometheus::Error> {
    if !cfg!(target_os = "linux") {
        return Ok(None);
    }
    let gauge = GaugeVec::new(prometheus::Opts::new(name, help), &[])?;
    registry.register(Box::new(gauge.clone()))?;
    Ok(Some(gauge))
}

pub(super) fn set_optional_gauge(gauge: &Option<GaugeVec>, value: Option<f64>) {
    let Some(gauge) = gauge else {
        return;
    };
    let labels: &[&str] = &[];
    if let Some(value) = value {
        gauge.with_label_values(labels).set(value);
    } else {
        let _ = gauge.remove_label_values(labels);
    }
}
