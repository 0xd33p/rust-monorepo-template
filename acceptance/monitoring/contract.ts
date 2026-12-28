import { assertEqual } from '../assertions'
import type { Viewport } from '../config'
import type { BrowserApiResult } from './api'

export function assertOverviewContract(
  response: BrowserApiResult,
  viewport: Viewport,
): void {
  const body = response.body as Record<string, unknown>
  assertEqual(typeof body.collected_at, 'string', 'collected_at field')
  const service = body.service as Record<string, unknown>
  assertEqual(service.status, 'ok', 'service status field')
  assertEqual(service.version, '0.1.0', 'service version field')
  assertEqual(typeof service.uptime_seconds, 'number', 'uptime field')
  assertEqual(service.database_ready, true, 'database_ready field')
  const http = body.http as Record<string, unknown>
  assertEqual(typeof http.request_rate, 'number', 'request_rate field')
  const latency = http.latency_ms as Record<string, unknown>
  for (const field of ['p50', 'p95', 'p99']) {
    assertEqual(typeof latency[field], 'number', `latency ${field} field`)
  }
  assertEqual(typeof http.rate_5xx, 'number', 'rate_5xx field')
  assertEqual(
    typeof http.in_flight_requests,
    'number',
    'in_flight_requests field',
  )
  assertEqual(typeof http.count_429, 'number', 'count_429 field')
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
  const endpoints = body.endpoints as Array<Record<string, unknown>>
  assertEqual(Array.isArray(endpoints), true, 'endpoints array')
  const notesEndpoint = endpoints.find(
    (endpoint) =>
      endpoint.method === 'POST' && endpoint.route === '/api/notes',
  )
  assertEqual(
    notesEndpoint !== undefined,
    true,
    `POST /api/notes endpoint at ${viewport.label}px`,
  )
  for (const field of [
    'requests',
    'p95_latency_ms',
    'rate_5xx',
    'count_429',
  ]) {
    assertEqual(
      typeof notesEndpoint?.[field],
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
}
