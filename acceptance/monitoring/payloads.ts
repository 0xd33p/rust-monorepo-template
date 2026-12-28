export function unavailableEmptyOverviewPayload() {
  const http = {
    request_rate: 0,
    latency_ms: { p50: 0, p95: 0, p99: 0 },
    rate_5xx: 0,
    in_flight_requests: 0,
    count_429: 0,
  }
  return {
    collected_at: new Date().toISOString(),
    window: '5m',
    service: {
      status: 'ok',
      version: '0.1.0',
      uptime_seconds: 1,
      database_ready: true,
    },
    http,
    window_kpis: http,
    series: [],
    process: {
      cpu_percent: null,
      resident_memory_bytes: null,
      threads: null,
      open_fds: null,
    },
    database: { pool: null },
    endpoints: [],
  }
}

const WINDOW_RATES = {
  '5m': { kpi: 1.25, points: [1.25, 2.5] },
  '15m': { kpi: 2.5, points: [2.5, 1.25] },
  '1h': { kpi: 0.5, points: [0.5, 2] },
} as const

export function windowedOverviewPayload(window: keyof typeof WINDOW_RATES) {
  const rates = WINDOW_RATES[window]
  return {
    collected_at: '2026-01-01T00:00:05.000Z',
    window,
    service: {
      status: 'ok',
      version: '0.1.0',
      uptime_seconds: 5,
      database_ready: true,
    },
    http: {
      request_rate: 1,
      latency_ms: { p50: 1, p95: 2, p99: 3 },
      rate_5xx: 0,
      in_flight_requests: 0,
      count_429: 0,
    },
    window_kpis: {
      request_rate: rates.kpi,
      latency_ms: { p50: 10, p95: 20, p99: 30 },
      rate_5xx: 0,
      in_flight_requests: 0,
      count_429: 0,
    },
    series: [
      {
        timestamp: '2026-01-01T00:00:00.000Z',
        request_rate: rates.points[0],
        latency_ms: { p50: 10, p95: 20, p99: 30 },
        rate_5xx: 0,
        in_flight_requests: 0,
        count_429: 0,
        cpu_percent: 10,
        resident_memory_bytes: 100 * 1024 * 1024,
        pool_utilization: 0.25,
      },
      {
        timestamp: '2026-01-01T00:00:05.000Z',
        request_rate: rates.points[1],
        latency_ms: { p50: 12, p95: 22, p99: 32 },
        rate_5xx: 0,
        in_flight_requests: 1,
        count_429: 0,
        cpu_percent: 20,
        resident_memory_bytes: 101 * 1024 * 1024,
        pool_utilization: 0.3,
      },
    ],
    process: {
      cpu_percent: 20,
      resident_memory_bytes: 101 * 1024 * 1024,
      threads: 4,
      open_fds: 10,
    },
    database: { pool: { size: 2, idle: 1, active: 1, max: 10 } },
    endpoints: [],
  }
}
