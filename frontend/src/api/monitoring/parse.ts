import { ApiError, isRecord } from '../client'
import type {
  DatabasePoolTelemetry,
  DatabaseTelemetry,
  EndpointPerformance,
  HttpKpis,
  LatencyPercentiles,
  MonitoringOverview,
  MonitoringSeriesPoint,
  MonitoringWindow,
  ProcessTelemetry,
  ServiceStatus,
} from './types'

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

function parseOptionalNumber(value: unknown, status: number): number | null {
  if (value === null) {
    return null
  }
  if (isFiniteNumber(value)) {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

function parseProcess(value: unknown, status: number): ProcessTelemetry {
  if (!isRecord(value)) {
    throw new ApiError(status, 'invalid_response')
  }
  return {
    cpu_percent: parseOptionalNumber(value.cpu_percent, status),
    resident_memory_bytes: parseOptionalNumber(
      value.resident_memory_bytes,
      status,
    ),
    threads: parseOptionalNumber(value.threads, status),
    open_fds: parseOptionalNumber(value.open_fds, status),
  }
}

function parsePool(
  value: unknown,
  status: number,
): DatabasePoolTelemetry | null {
  if (value === null) {
    return null
  }
  if (
    isRecord(value) &&
    isFiniteNumber(value.size) &&
    isFiniteNumber(value.idle) &&
    isFiniteNumber(value.active) &&
    isFiniteNumber(value.max)
  ) {
    return {
      size: value.size,
      idle: value.idle,
      active: value.active,
      max: value.max,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseDatabase(value: unknown, status: number): DatabaseTelemetry {
  if (!isRecord(value)) {
    throw new ApiError(status, 'invalid_response')
  }
  return {
    pool: parsePool(value.pool, status),
  }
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

function parseWindow(value: unknown, status: number): MonitoringWindow {
  if (value === '5m' || value === '15m' || value === '1h') {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

function parseSeriesPoint(
  value: unknown,
  status: number,
): MonitoringSeriesPoint {
  if (
    isRecord(value) &&
    typeof value.timestamp === 'string' &&
    isFiniteNumber(value.request_rate) &&
    isFiniteNumber(value.rate_5xx) &&
    isFiniteNumber(value.in_flight_requests) &&
    isFiniteNumber(value.count_429)
  ) {
    return {
      timestamp: value.timestamp,
      request_rate: value.request_rate,
      latency_ms: parseLatency(value.latency_ms, status),
      rate_5xx: value.rate_5xx,
      in_flight_requests: value.in_flight_requests,
      count_429: value.count_429,
      cpu_percent: parseOptionalNumber(value.cpu_percent, status),
      resident_memory_bytes: parseOptionalNumber(
        value.resident_memory_bytes,
        status,
      ),
      pool_utilization: parseOptionalNumber(value.pool_utilization, status),
    }
  }
  throw new ApiError(status, 'invalid_response')
}

export function parseOverview(body: unknown, status: number): MonitoringOverview {
  if (
    isRecord(body) &&
    typeof body.collected_at === 'string' &&
    Array.isArray(body.endpoints) &&
    Array.isArray(body.series)
  ) {
    return {
      collected_at: body.collected_at,
      window: parseWindow(body.window, status),
      service: parseService(body.service, status),
      http: parseHttp(body.http, status),
      window_kpis: parseHttp(body.window_kpis, status),
      series: body.series.map((point) => parseSeriesPoint(point, status)),
      process: parseProcess(body.process, status),
      database: parseDatabase(body.database, status),
      endpoints: body.endpoints.map((endpoint) =>
        parseEndpoint(endpoint, status),
      ),
    }
  }
  throw new ApiError(status, 'invalid_response')
}
