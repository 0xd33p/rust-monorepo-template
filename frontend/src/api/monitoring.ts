import { ApiError, apiFetch, isRecord, readApiError } from './client'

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

export interface EndpointPerformance {
  method: string
  route: string
  requests: number
  p95_latency_ms: number
  rate_5xx: number
  count_429: number
}

export interface MonitoringOverview {
  collected_at: string
  service: ServiceStatus
  http: HttpKpis
  endpoints: EndpointPerformance[]
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function parseService(value: unknown, status: number): ServiceStatus {
  if (
    isRecord(value) &&
    typeof value.status === 'string' &&
    typeof value.version === 'string' &&
    isFiniteNumber(value.uptime_seconds) &&
    typeof value.database_ready === 'boolean'
  ) {
    return {
      status: value.status,
      version: value.version,
      uptime_seconds: value.uptime_seconds,
      database_ready: value.database_ready,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseLatency(value: unknown, status: number): LatencyPercentiles {
  if (
    isRecord(value) &&
    isFiniteNumber(value.p50) &&
    isFiniteNumber(value.p95) &&
    isFiniteNumber(value.p99)
  ) {
    return { p50: value.p50, p95: value.p95, p99: value.p99 }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseHttp(value: unknown, status: number): HttpKpis {
  if (
    isRecord(value) &&
    isFiniteNumber(value.request_rate) &&
    isFiniteNumber(value.rate_5xx) &&
    isFiniteNumber(value.in_flight_requests) &&
    isFiniteNumber(value.count_429)
  ) {
    return {
      request_rate: value.request_rate,
      latency_ms: parseLatency(value.latency_ms, status),
      rate_5xx: value.rate_5xx,
      in_flight_requests: value.in_flight_requests,
      count_429: value.count_429,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseEndpoint(value: unknown, status: number): EndpointPerformance {
  if (
    isRecord(value) &&
    typeof value.method === 'string' &&
    typeof value.route === 'string' &&
    isFiniteNumber(value.requests) &&
    isFiniteNumber(value.p95_latency_ms) &&
    isFiniteNumber(value.rate_5xx) &&
    isFiniteNumber(value.count_429)
  ) {
    return {
      method: value.method,
      route: value.route,
      requests: value.requests,
      p95_latency_ms: value.p95_latency_ms,
      rate_5xx: value.rate_5xx,
      count_429: value.count_429,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseOverview(body: unknown, status: number): MonitoringOverview {
  if (
    isRecord(body) &&
    typeof body.collected_at === 'string' &&
    Array.isArray(body.endpoints)
  ) {
    return {
      collected_at: body.collected_at,
      service: parseService(body.service, status),
      http: parseHttp(body.http, status),
      endpoints: body.endpoints.map((endpoint) =>
        parseEndpoint(endpoint, status),
      ),
    }
  }
  throw new ApiError(status, 'invalid_response')
}

export async function fetchMonitoringOverview(): Promise<MonitoringOverview> {
  const response = await apiFetch('/api/monitoring/overview')
  if (!response.ok) {
    throw await readApiError(response)
  }
  return parseOverview(await response.json(), response.status)
}
