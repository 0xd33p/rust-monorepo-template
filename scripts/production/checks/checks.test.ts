import { expect, test } from 'bun:test'
import {
  assertNoProblems,
  runNamedChecks,
  runStep,
} from './checks'

test('runNamedChecks runs checks in order and logs concise evidence', async () => {
  const lines: string[] = []
  const order: string[] = []
  const results = await runNamedChecks(
    [
      {
        name: 'HTTPS app',
        run: async () => {
          order.push('app')
          return '200 CSP headers'
        },
      },
      {
        name: 'API health',
        run: async () => {
          order.push('api')
        },
      },
    ],
    (line) => lines.push(line),
  )
  expect(order).toEqual(['app', 'api'])
  expect(results).toEqual([
    { name: 'HTTPS app', evidence: '200 CSP headers' },
    { name: 'API health', evidence: 'ok' },
  ])
  expect(lines).toEqual([
    '[production] ok HTTPS app: 200 CSP headers',
    '[production] ok API health: ok',
  ])
})

test('runNamedChecks stops at the first failure and names the check and problem', async () => {
  const lines: string[] = []
  const order: string[] = []
  let message = ''
  try {
    await runNamedChecks(
      [
        {
          name: 'first',
          run: async () => {
            order.push('first')
          },
        },
        {
          name: 'API error envelope',
          run: async () => {
            order.push('api')
            throw new Error('expected HTTP 404, got 200')
          },
        },
        {
          name: 'later',
          run: async () => {
            order.push('later')
          },
        },
      ],
      (line) => lines.push(line),
    )
  } catch (error) {
    message = (error as Error).message
  }
  expect(order).toEqual(['first', 'api'])
  expect(message).toBe(
    'Check "API error envelope" failed: expected HTTP 404, got 200',
  )
  expect(lines).toEqual(['[production] ok first: ok'])
})

test('runStep wraps setup failures with the step name and preserves the command detail', async () => {
  expect(await runStep('build images', async () => 'done')).toBe('done')
  await expect(
    runStep('build images', async () => {
      throw new Error('docker compose build failed with code 1')
    }),
  ).rejects.toThrow(
    'Production smoke step "build images" failed:\n' +
      'docker compose build failed with code 1',
  )
})

test('assertNoProblems joins all expected and actual problems', () => {
  expect(() => assertNoProblems([])).not.toThrow()
  expect(() =>
    assertNoProblems([
      'expected HTTP 200, got 500',
      'missing Strict-Transport-Security',
    ]),
  ).toThrow(
    'expected HTTP 200, got 500; missing Strict-Transport-Security',
  )
})
