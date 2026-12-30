import type { ProductionPorts, HttpResponse } from '../types'
import type { PublishedPort } from '../docker/parsers'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function header(headers: Record<string, string>, name: string): string | undefined {
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value.trim()
    }
  }
  return undefined
}

export function redirectProblems(
  response: HttpResponse,
  expectedPath: string,
  expectedHost = 'localhost',
): string[] {
  const problems: string[] = []
  if (![301, 302, 307, 308].includes(response.status)) {
    problems.push(
      `expected HTTP redirect (301, 302, 307, or 308), got ${response.status}`,
    )
  }
  const location = header(response.headers, 'location')
  if (!location) {
    problems.push('missing Location header')
    return problems
  }
  let url: URL
  try {
    url = new URL(location)
  } catch {
    problems.push(`Location is not a valid URL: "${location}"`)
    return problems
  }
  if (url.protocol !== 'https:') {
    problems.push(`Location must use https, got "${location}"`)
  }
  if (url.hostname !== expectedHost) {
    problems.push(
      `Location host expected "${expectedHost}", got "${url.hostname}"`,
    )
  }
  if (url.port !== '') {
    problems.push(
      `Location must omit the mapped port, got "${url.port}"`,
    )
  }
  const actualPath = `${url.pathname}${url.search}`
  if (actualPath !== expectedPath) {
    problems.push(
      `Location path expected "${expectedPath}", got "${actualPath}"`,
    )
  }
  return problems
}

function expectJsonContentType(
  response: HttpResponse,
  problems: string[],
): boolean {
  const contentType = header(response.headers, 'content-type')
  if (!contentType || !contentType.toLowerCase().startsWith('application/json')) {
    problems.push(
      `expected Content-Type application/json, got "${contentType ?? '(missing)'}"`,
    )
    return false
  }
  return true
}

function parseJsonBody(
  response: HttpResponse,
  label: string,
): unknown | undefined {
  try {
    return JSON.parse(response.body)
  } catch {
    return undefined
  }
}

export function errorEnvelopeProblems(
  response: HttpResponse,
  expectedStatus: number,
  expectedCode: string,
): string[] {
  const problems: string[] = []
  if (response.status !== expectedStatus) {
    problems.push(`expected HTTP ${expectedStatus}, got ${response.status}`)
  }
  expectJsonContentType(response, problems)
  const parsed = parseJsonBody(response, 'error envelope')
  if (parsed === undefined) {
    problems.push('expected a JSON error envelope')
    return problems
  }
  if (!isRecord(parsed) || !isRecord(parsed.error)) {
    problems.push('expected a JSON error envelope')
    return problems
  }
  const error = parsed.error
  if (error.code !== expectedCode) {
    problems.push(
      `expected error code "${expectedCode}", got "${String(error.code)}"`,
    )
  }
  if (typeof error.message !== 'string' || error.message.trim().length === 0) {
    problems.push('expected a non-empty error message')
  }
  return problems
}

export function jsonOkProblems(
  response: HttpResponse,
  expectedStatus: number,
): string[] {
  const problems: string[] = []
  if (response.status !== expectedStatus) {
    problems.push(`expected HTTP ${expectedStatus}, got ${response.status}`)
  }
  expectJsonContentType(response, problems)
  const parsed = parseJsonBody(response, 'status body')
  if (!isRecord(parsed)) {
    problems.push('expected a JSON status body')
    return problems
  }
  if (parsed.status !== 'ok') {
    problems.push(`expected JSON status "ok", got "${String(parsed.status)}"`)
  }
  return problems
}

export function indexHtmlProblems(body: string): string[] {
  const lower = body.toLowerCase()
  if (!lower.includes('<!doctype html>') || !lower.includes('id="root"')) {
    return ['expected the SPA index.html document']
  }
  return []
}

export function nonRootUidProblems(output: string): string[] {
  const trimmed = output.trim()
  if (!/^\d+$/.test(trimmed)) {
    return [`expected numeric uid, got "${trimmed}"`]
  }
  const uid = Number(trimmed)
  if (uid === 0) {
    return ['backend runs as uid 0 (root)']
  }
  return []
}

export function migrationCountProblems(
  output: string,
  expectedCount: number,
): string[] {
  const trimmed = output.trim()
  if (!/^\d+$/.test(trimmed)) {
    return [`expected numeric migration count, got "${trimmed}"`]
  }
  const count = Number(trimmed)
  const problems: string[] = []
  if (count !== expectedCount) {
    problems.push(`expected ${expectedCount} applied migrations, got ${count}`)
  }
  if (count < 1) {
    problems.push('expected at least one applied migration, got 0')
  }
  return problems
}

export function noPublishedPortsProblems(
  ports: PublishedPort[],
  service: string,
): string[] {
  if (ports.length === 0) {
    return []
  }
  const summary = ports
    .map((port) => `${port.containerPort}->${port.hostPort}`)
    .join(', ')
  return [`expected no published host ports for ${service}, got ${summary}`]
}

export function webPublishedPortsProblems(
  ports: PublishedPort[],
  expected: ProductionPorts,
): string[] {
  const problems: string[] = []
  const byContainerPort = new Map<string, Set<string>>()
  for (const port of ports) {
    const set = byContainerPort.get(port.containerPort) ?? new Set<string>()
    set.add(port.hostPort)
    byContainerPort.set(port.containerPort, set)
  }
  const expectedMappings: Array<[string, string]> = [
    ['80/tcp', String(expected.http)],
    ['443/tcp', String(expected.https)],
  ]
  for (const [containerPort, hostPort] of expectedMappings) {
    const actual = byContainerPort.get(containerPort)
    if (!actual) {
      problems.push(
        `expected published port ${containerPort} -> host ${hostPort}, got none`,
      )
    } else if (actual.size !== 1 || !actual.has(hostPort)) {
      problems.push(
        `expected published port ${containerPort} -> host ${hostPort}, got ${[...actual].join(', ')}`,
      )
    }
  }
  const expectedPorts = new Set(expectedMappings.map(([containerPort]) => containerPort))
  for (const [containerPort, hostPorts] of byContainerPort) {
    if (!expectedPorts.has(containerPort)) {
      problems.push(
        `unexpected published port ${containerPort} -> host ${[...hostPorts].join(', ')}`,
      )
    }
  }
  return problems
}
