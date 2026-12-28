import { assertEqual } from '../assertions'
import type { Viewport } from '../config'
import type { BrowserApiResult } from './api'

function assertHttpKpis(value: unknown, label: string): void {
  const kpis = value as Record<string, unknown>
  assertEqual(typeof kpis.request_rate, 'number', `${label} request_rate field`)
  const latency = kpis.latency_ms as Record<string, unknown>
  for (const field of ['p50', 'p95', 'p99']) {
    assertEqual(
      typeof latency[field],
      'number',
      `${label} latency ${field} field`,
    )
  }
  assertEqual(typeof kpis.rate_5xx, 'number', `${label} rate_5xx field`)
  assertEqual(
    typeof kpis.in_flight_requests,
    'number',
    `${label} in_flight_requests field`,
  )
  assertEqual(typeof kpis.count_429, 'number', `${label} count_429 field`)
}

export function assertOverviewContract(
  response: BrowserApiResult,
  viewport: Viewport,
): void {
  const body = response.body as Record<string, unknown>
  assertEqual(typeof body.collected_at, 'string', 'collected_at field')
  assertEqual(body.window, '5m', 'window field')
  const service = body.service as Record<string, unknown>
  assertEqual(service.status, 'ok', 'service status field')
  assertEqual(service.version, '0.1.0', 'service version field')
  assertEqual(typeof service.uptime_seconds, 'number', 'uptime field')
  assertEqual(service.database_ready, true, 'database_ready field')
  assertHttpKpis(body.http, 'http')
  assertHttpKpis(body.window_kpis, 'window_kpis')
  const series = body.series as Array<Record<string, unknown>>
  assertEqual(Array.isArray(series), true, 'series array')
  assertEqual(series.length > 0, true, 'series records samples')
  assertEqual(series.length <= 720, true, 'series history is bounded')
  for (const point of series) {
    assertEqual(typeof point.timestamp, 'string', 'series timestamp field')
    assertEqual(
      typeof point.request_rate,
      'number',
      'series request_rate field',
    )
    const latency = point.latency_ms as Record<string, unknown>
    for (const field of ['p50', 'p95', 'p99']) {
      assertEqual(
        typeof latency[field],
        'number',
        `series latency ${field} field`,
      )
    }
    assertEqual(typeof point.rate_5xx, 'number', 'series rate_5xx field')
    assertEqual(
      typeof point.in_flight_requests,
      'number',
      'series in_flight_requests field',
    )
    assertEqual(typeof point.count_429, 'number', 'series count_429 field')
    for (const field of [
      'cpu_percent',
      'resident_memory_bytes',
      'pool_utilization',
    ]) {
      assertEqual(
        typeof point[field] === 'number' || point[field] === null,
        true,
        `series ${field} field`,
      )
    }
  }
  const process = body.process as Record<string, unknown>
  assertEqual(
    typeof process.cpu_percent === 'number' && process.cpu_percent >= 0,
    true,
    'process cpu_percent field',
  )
  assertEqual(
    typeof process.resident_memory_bytes === 'number' &&
      process.resident_memory_bytes > 0,
    true,
    'process resident_memory_bytes field',
  )
  assertEqual(
    typeof process.threads === 'number' && process.threads >= 1,
    true,
    'process threads field',
  )
  assertEqual(
    typeof process.open_fds === 'number' && process.open_fds >= 1,
    true,
    'process open_fds field',
  )
  const database = body.database as Record<string, unknown>
  const pool = database.pool as Record<string, unknown> | null
  assertEqual(pool !== null, true, 'database pool field')
  for (const field of ['size', 'idle', 'active', 'max']) {
    assertEqual(
      typeof pool?.[field],
      'number',
      `database pool ${field} field`,
    )
  }
  const poolSize = pool?.size as number
  const poolIdle = pool?.idle as number
  const poolActive = pool?.active as number
  const poolMax = pool?.max as number
  assertEqual(poolMax >= poolSize, true, 'database pool max bounds size')
  assertEqual(poolIdle <= poolSize, true, 'database pool idle bounds size')
  assertEqual(
    poolActive,
    poolSize - poolIdle,
    'database pool active is size minus idle',
  )
  const operations = database.operations as Array<Record<string, unknown>>
  assertEqual(Array.isArray(operations), true, 'database operations array')
  assertEqual(operations.length > 0, true, 'database operations recorded')
  const roleCreate = operations.find(
    (operation) => operation.operation === 'rbac_role_create',
  )
  assertEqual(
    roleCreate !== undefined,
    true,
    `rbac_role_create operation at ${viewport.label}px`,
  )
  for (const field of ['requests', 'errors']) {
    assertEqual(
      typeof roleCreate?.[field],
      'number',
      `database operation ${field} field`,
    )
  }
  const operationLatency = roleCreate?.latency_ms as Record<string, unknown>
  for (const field of ['p50', 'p95', 'p99']) {
    assertEqual(
      typeof operationLatency[field] === 'number' &&
        (operationLatency[field] as number) >= 0,
      true,
      `database operation latency ${field} field`,
    )
  }
  for (const operation of operations) {
    assertEqual(
      typeof operation.operation === 'string' &&
        /^[a-z][a-z0-9_]*$/.test(operation.operation),
      true,
      `fixed database operation label ${String(operation.operation)}`,
    )
  }
  const endpoints = body.endpoints as Array<Record<string, unknown>>
  assertEqual(Array.isArray(endpoints), true, 'endpoints array')
  const rolesEndpoint = endpoints.find(
    (endpoint) =>
      endpoint.method === 'POST' && endpoint.route === '/api/roles',
  )
  assertEqual(
    rolesEndpoint !== undefined,
    true,
    `POST /api/roles endpoint at ${viewport.label}px`,
  )
  for (const field of [
    'requests',
    'p95_latency_ms',
    'rate_5xx',
    'count_429',
  ]) {
    assertEqual(
      typeof rolesEndpoint?.[field],
      'number',
      `endpoint ${field} field`,
    )
  }
  assertEqual(
    endpoints.some((endpoint) =>
      String(endpoint.route).includes('/api/monitoring'),
    ),
    false,
    'monitoring overview route excluded from endpoints',
  )
  const auth = body.auth as Record<string, unknown>
  for (const field of [
    'sign_in_success',
    'sign_in_failure',
    'sign_in_lockout',
    'rate_limited',
    'registration',
    'setup_completed',
    'csrf_rejected',
  ]) {
    assertEqual(typeof auth[field], 'number', `auth ${field} field`)
  }
  const backgroundTasks = body.background_tasks as Array<Record<string, unknown>>
  assertEqual(Array.isArray(backgroundTasks), true, 'background_tasks array')
  const cleanup = backgroundTasks.find(
    (task) => task.name === 'session_cleanup',
  )
  assertEqual(cleanup !== undefined, true, 'session_cleanup task field')
  assertEqual(
    ['pending', 'healthy', 'error'].includes(String(cleanup?.status)),
    true,
    'session_cleanup status field',
  )
  assertEqual(
    cleanup?.last_success_at === null ||
      typeof cleanup?.last_success_at === 'string',
    true,
    'session_cleanup last_success_at field',
  )
  assertEqual(
    cleanup?.last_duration_ms === null ||
      typeof cleanup?.last_duration_ms === 'number',
    true,
    'session_cleanup last_duration_ms field',
  )
  assertEqual(
    typeof cleanup?.consecutive_failures,
    'number',
    'session_cleanup consecutive_failures field',
  )
  const alerts = body.alerts as Array<Record<string, unknown>>
  assertEqual(Array.isArray(alerts), true, 'alerts array')
  for (const alert of alerts) {
    assertEqual(
      typeof alert.code === 'string' && alert.code.length > 0,
      true,
      'alert code field',
    )
    assertEqual(
      alert.severity === 'warning' || alert.severity === 'critical',
      true,
      'alert severity field',
    )
    assertEqual(
      alert.task === null || typeof alert.task === 'string',
      true,
      'alert task field',
    )
  }
}
