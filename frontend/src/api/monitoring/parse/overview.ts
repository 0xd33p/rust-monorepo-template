import { ApiError, isRecord } from '../../client'
import type {
  DatabaseOperationTelemetry,
  DatabasePoolTelemetry,
  DatabaseTelemetry,
  EndpointPerformance,
  HttpKpis,
  LatencyPercentiles,
  MonitoringSeriesPoint,
  MonitoringWindow,
  ProcessTelemetry,
  ServiceStatus,
} from '../types'
import { isFiniteNumber, parseOptionalNumber } from './primitives'

export function parseService(value: unknown, status: number): ServiceStatus {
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

export function parseHttp(value: unknown, status: number): HttpKpis {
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

export function parseProcess(value: unknown, status: number): ProcessTelemetry {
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

function parseDatabaseOperation(
  value: unknown,
  status: number,
): DatabaseOperationTelemetry {
  if (
    isRecord(value) &&
    typeof value.operation === 'string' &&
    isFiniteNumber(value.requests) &&
    isFiniteNumber(value.errors)
  ) {
    return {
      operation: value.operation,
      requests: value.requests,
      latency_ms: parseLatency(value.latency_ms, status),
      errors: value.errors,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

export function parseDatabase(
  value: unknown,
  status: number,
): DatabaseTelemetry {
  if (!isRecord(value) || !Array.isArray(value.operations)) {
    throw new ApiError(status, 'invalid_response')
  }
  return {
    pool: parsePool(value.pool, status),
    operations: value.operations.map((operation) =>
      parseDatabaseOperation(operation, status),
    ),
  }
}

export function parseEndpoint(
  value: unknown,
  status: number,
): EndpointPerformance {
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

export function parseWindow(
  value: unknown,
  status: number,
): MonitoringWindow {
  if (value === '5m' || value === '15m' || value === '1h') {
    return value
  }
  throw new ApiError(status, 'invalid_response')
}

export function parseSeriesPoint(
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
