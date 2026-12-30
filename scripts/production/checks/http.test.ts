import { expect, test } from 'bun:test'
import { createServer } from 'node:http'
import {
  extractAssetPaths,
  httpRequest,
  parseCurlResponse,
} from './http'

test('extractAssetPaths finds unique /assets references in document order', () => {
  const html = [
    '<script type="module" crossorigin src="/assets/index-abc.js"></script>',
    '<link rel="modulepreload" href="/assets/chunk-1.js">',
    '<link rel="stylesheet" href="/assets/index-def.css">',
    '<link rel="icon" href="/logo.svg">',
    '<script src="/assets/index-abc.js"></script>',
  ].join('\n')
  expect(extractAssetPaths(html)).toEqual([
    '/assets/index-abc.js',
    '/assets/chunk-1.js',
    '/assets/index-def.css',
  ])
  expect(extractAssetPaths('<html></html>')).toEqual([])
})

test('parseCurlResponse parses status, lowercase headers, duplicate headers, and body', () => {
  const raw = [
    'HTTP/1.1 200 OK',
    'Content-Type: text/html; charset=utf-8',
    'X-Test: one',
    'Set-Cookie: a=1',
    'Set-Cookie: b=2',
    '',
    '<html>body</html>',
  ].join('\r\n')
  expect(parseCurlResponse(raw)).toEqual({
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'x-test': 'one',
      'set-cookie': 'a=1, b=2',
    },
    body: '<html>body</html>',
  })
  expect(
    parseCurlResponse('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n'),
  ).toEqual({
    status: 404,
    headers: { 'content-length': '0' },
    body: '',
  })
  expect(() => parseCurlResponse('not http')).toThrow(
    'Unexpected curl response',
  )
})

test('httpRequest returns status and headers without following redirects', async () => {
  const server = createServer((request, response) => {
    response.statusCode = 302
    response.setHeader('Location', 'https://example.test/elsewhere')
    response.setHeader('X-Smoke', 'yes')
    response.end('redirect body')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('expected a TCP address')
    }
    const result = await httpRequest(
      `http://127.0.0.1:${address.port}/notes`,
      { insecure: true, timeoutMs: 2_000 },
    )
    expect(result.status).toBe(302)
    expect(result.headers.location).toBe('https://example.test/elsewhere')
    expect(result.headers['x-smoke']).toBe('yes')
    expect(result.body).toBe('redirect body')
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
