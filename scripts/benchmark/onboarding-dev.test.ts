import { expect, test } from 'bun:test'
import { waitForUrlsReady } from './onboarding-dev'

const targets = [
  { url: 'http://127.0.0.1:3000/api/health', label: 'backend health' },
  { url: 'http://127.0.0.1:5173', label: 'frontend dev server' },
]

test('waitForUrlsReady polls until every target returns a successful response', async () => {
  let clock = 0
  const responses: Record<string, number[]> = {
    'http://127.0.0.1:3000/api/health': [503, 200],
    'http://127.0.0.1:5173': [200],
  }
  const calls: string[] = []
  await waitForUrlsReady({
    targets,
    timeoutMs: 1_000,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms
    },
    pollMs: 100,
    fetchImpl: (async (input) => {
      const url = String(input)
      calls.push(url)
      const status = responses[url]?.shift() ?? 503
      return new Response('', { status })
    }) as typeof fetch,
  })
  expect(calls.filter((url) => url === targets[0].url)).toHaveLength(2)
  expect(calls.filter((url) => url === targets[1].url)).toHaveLength(1)
  expect(clock).toBe(100)
})

test('waitForUrlsReady fails with labels and last errors after the timeout', async () => {
  let clock = 0
  let message = ''
  try {
    await waitForUrlsReady({
      targets,
      timeoutMs: 250,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms
      },
      pollMs: 100,
      fetchImpl: (async (input) => {
        if (String(input) === targets[0].url) {
          throw new Error('connection refused')
        }
        return new Response('', { status: 503 })
      }) as typeof fetch,
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('backend health (connection refused)')
  expect(message).toContain('frontend dev server (HTTP 503)')
  expect(message).toContain('did not become ready within 250ms')
})

test('waitForUrlsReady stops polling when the child process check fails', async () => {
  let checks = 0
  await expect(
    waitForUrlsReady({
      targets,
      timeoutMs: 1_000,
      now: () => 0,
      sleep: async () => undefined,
      fetchImpl: (async () =>
        new Response('', { status: 503 })) as typeof fetch,
      checkFailed: () => {
        checks += 1
        if (checks === 2) {
          throw new Error('bun run dev exited early')
        }
      },
    }),
  ).rejects.toThrow('bun run dev exited early')
})
