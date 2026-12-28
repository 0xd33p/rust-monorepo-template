export function unavailableEmptyOverviewPayload() {
  return {
    collected_at: new Date().toISOString(),
    service: {
      status: 'ok',
      version: '0.1.0',
      uptime_seconds: 1,
      database_ready: true,
    },
    http: {
      request_rate: 0,
      latency_ms: { p50: 0, p95: 0, p99: 0 },
      rate_5xx: 0,
      in_flight_requests: 0,
      count_429: 0,
    },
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
