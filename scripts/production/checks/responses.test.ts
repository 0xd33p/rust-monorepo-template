import { expect, test } from 'bun:test'
import {
  errorEnvelopeProblems,
  indexHtmlProblems,
  jsonOkProblems,
  migrationCountProblems,
  noPublishedPortsProblems,
  nonRootUidProblems,
  redirectProblems,
  webPublishedPortsProblems,
} from './responses'

function response(
  status: number,
  headers: Record<string, string>,
  body: string,
) {
  return { status, headers, body }
}

test('redirectProblems accepts an HTTPS redirect that preserves path and query without the mapped port', () => {
  expect(
    redirectProblems(
      response(308, { location: 'https://localhost/notes?from=smoke' }, ''),
      '/notes?from=smoke',
    ),
  ).toEqual([])
})

test('redirectProblems reports wrong status, missing location, insecure scheme, wrong host, and wrong path', () => {
  expect(
    redirectProblems(response(200, {}, ''), '/notes').join('\n'),
  ).toContain('expected HTTP redirect (301, 302, 307, or 308), got 200')
  expect(redirectProblems(response(308, {}, ''), '/notes')).toContain(
    'missing Location header',
  )
  expect(
    redirectProblems(
      response(308, { location: 'http://localhost/notes' }, ''),
      '/notes',
    ).join('\n'),
  ).toContain('Location must use https, got "http://localhost/notes"')
  expect(
    redirectProblems(
      response(308, { location: 'https://example.test/notes' }, ''),
      '/notes',
    ).join('\n'),
  ).toContain('Location host expected "localhost", got "example.test"')
  expect(
    redirectProblems(
      response(308, { location: 'https://localhost:41000/notes' }, ''),
      '/notes',
    ).join('\n'),
  ).toContain('Location must omit the mapped port, got "41000"')
  expect(
    redirectProblems(
      response(308, { location: 'https://localhost/other' }, ''),
      '/notes',
    ).join('\n'),
  ).toContain('Location path expected "/notes", got "/other"')
  expect(
    redirectProblems(
      response(308, { location: 'not a url' }, ''),
      '/notes',
    ).join('\n'),
  ).toContain('Location is not a valid URL')
})

test('errorEnvelopeProblems validates status, content type, JSON, code, and message', () => {
  const valid = response(
    404,
    { 'content-type': 'application/json' },
    JSON.stringify({
      error: { code: 'not_found', message: 'The requested resource was not found.' },
    }),
  )
  expect(errorEnvelopeProblems(valid, 404, 'not_found')).toEqual([])
  expect(
    errorEnvelopeProblems({ ...valid, status: 200 }, 404, 'not_found'),
  ).toContain('expected HTTP 404, got 200')
  expect(
    errorEnvelopeProblems(
      { ...valid, headers: { 'content-type': 'text/html' } },
      404,
      'not_found',
    ),
  ).toContain('expected Content-Type application/json, got "text/html"')
  expect(
    errorEnvelopeProblems(
      { ...valid, body: 'not json' },
      404,
      'not_found',
    ).join('\n'),
  ).toContain('expected a JSON error envelope')
  expect(
    errorEnvelopeProblems(
      {
        ...valid,
        body: JSON.stringify({ error: { code: 'internal_error', message: 'x' } }),
      },
      404,
      'not_found',
    ).join('\n'),
  ).toContain('expected error code "not_found", got "internal_error"')
  expect(
    errorEnvelopeProblems(
      {
        ...valid,
        body: JSON.stringify({ error: { code: 'not_found', message: '' } }),
      },
      404,
      'not_found',
    ).join('\n'),
  ).toContain('expected a non-empty error message')
})

test('jsonOkProblems validates health/ready status and body', () => {
  const valid = response(
    200,
    { 'content-type': 'application/json' },
    '{"status":"ok"}',
  )
  expect(jsonOkProblems(valid, 200)).toEqual([])
  expect(jsonOkProblems({ ...valid, status: 503 }, 200)).toContain(
    'expected HTTP 200, got 503',
  )
  expect(
    jsonOkProblems({ ...valid, body: '{"status":"degraded"}' }, 200).join('\n'),
  ).toContain('expected JSON status "ok", got "degraded"')
})

test('indexHtmlProblems requires the SPA root document', () => {
  expect(indexHtmlProblems('<!doctype html><div id="root"></div>')).toEqual([])
  expect(indexHtmlProblems('not html').join('\n')).toContain(
    'expected the SPA index.html document',
  )
})

test('nonRootUidProblems rejects root and unparseable ids', () => {
  expect(nonRootUidProblems('10001')).toEqual([])
  expect(nonRootUidProblems('0')).toEqual([
    'backend runs as uid 0 (root)',
  ])
  expect(nonRootUidProblems('')).toContain('expected numeric uid, got ""')
})

test('migrationCountProblems requires the expected positive count', () => {
  expect(migrationCountProblems('11', 11)).toEqual([])
  expect(migrationCountProblems('10', 11)).toContain(
    'expected 11 applied migrations, got 10',
  )
  expect(migrationCountProblems('abc', 11)).toContain(
    'expected numeric migration count, got "abc"',
  )
})

test('published port validation distinguishes standalone, external, and private services', () => {
  const ports = [
    { containerPort: '80/tcp', hostIp: '0.0.0.0', hostPort: '41000' },
    { containerPort: '80/tcp', hostIp: '::', hostPort: '41000' },
    { containerPort: '443/tcp', hostIp: '0.0.0.0', hostPort: '41001' },
  ]
  expect(webPublishedPortsProblems(ports, { http: 41000, https: 41001 })).toEqual(
    [],
  )
  expect(
    webPublishedPortsProblems(ports, { http: 41002, https: 41001 }).join('\n'),
  ).toContain('expected published port 80/tcp -> host 41002, got 41000')
  expect(
    webPublishedPortsProblems(
      [...ports, { containerPort: '3000/tcp', hostIp: '0.0.0.0', hostPort: '3000' }],
      { http: 41000, https: 41001 },
    ).join('\n'),
  ).toContain('unexpected published port 3000/tcp')
  expect(noPublishedPortsProblems([], 'postgres')).toEqual([])
  expect(
    noPublishedPortsProblems(
      [{ containerPort: '5432/tcp', hostIp: '', hostPort: '5432' }],
      'postgres',
    ),
  ).toContain(
    'expected no published host ports for postgres, got 5432/tcp->5432',
  )
})
