export type MonitoringWindow = '5m' | '15m' | '1h'

export interface ServiceStatus {
  status: string
  version: string
  uptime_seconds: number
  database_ready: boolean
}

export interface LatencyPercentiles {
  p50: number
  p95: number
  p99: number
}

export interface HttpKpis {
  request_rate: number
  latency_ms: LatencyPercentiles
  rate_5xx: number
  in_flight_requests: number
  count_429: number
}

export interface ProcessTelemetry {
  cpu_percent: number | null
  resident_memory_bytes: number | null
  threads: number | null
  open_fds: number | null
}

export interface DatabasePoolTelemetry {
  size: number
  idle: number
  active: number
  max: number
}

export interface DatabaseTelemetry {
  pool: DatabasePoolTelemetry | null
}

export interface EndpointPerformance {
  method: string
  route: string
  requests: number
  p95_latency_ms: number
  rate_5xx: number
  count_429: number
}

export interface MonitoringSeriesPoint {
  timestamp: string
  request_rate: number
  latency_ms: LatencyPercentiles
  rate_5xx: number
  in_flight_requests: number
  count_429: number
  cpu_percent: number | null
  resident_memory_bytes: number | null
  pool_utilization: number | null
}

export interface MonitoringOverview {
  collected_at: string
  window: MonitoringWindow
  service: ServiceStatus
  http: HttpKpis
  window_kpis: HttpKpis
  series: MonitoringSeriesPoint[]
  process: ProcessTelemetry
  database: DatabaseTelemetry
  endpoints: EndpointPerformance[]
}
