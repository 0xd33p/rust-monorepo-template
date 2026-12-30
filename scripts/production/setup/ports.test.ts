import { expect, test } from 'bun:test'
import {
  allocateProductionPorts,
  assertProductionPortsFree,
  productionPortTargets,
  waitForProductionPortsFree,
} from './ports'

test('allocateProductionPorts asks for two distinct ports and names them', async () => {
  const values = [41000, 41000, 41001]
  const ports = await allocateProductionPorts(
    async () => values.shift() ?? 1,
  )
  expect(ports).toEqual({ http: 41000, https: 41001 })
  expect(productionPortTargets(ports)).toEqual([
    { label: 'HTTP', host: '127.0.0.1', port: 41000 },
    { label: 'HTTPS', host: '127.0.0.1', port: 41001 },
  ])
})

test('assertProductionPortsFree refuses a busy allocated port and stops', async () => {
  const checked: Array<[string, number]> = []
  await expect(
    assertProductionPortsFree(
      productionPortTargets({ http: 41000, https: 41001 }),
      async (host, port) => {
        checked.push([host, port])
        return port === 41000
      },
    ),
  ).rejects.toThrow(
    'HTTP port 127.0.0.1:41000 is already in use. Stop the process listening on that port and rerun bun run production.',
  )
  expect(checked).toEqual([['127.0.0.1', 41000]])
})

test('assertProductionPortsFree resolves when both ports are free', async () => {
  await expect(
    assertProductionPortsFree(
      productionPortTargets({ http: 41000, https: 41001 }),
      async () => false,
    ),
  ).resolves.toBeUndefined()
})

test('waitForProductionPortsFree retries until ports are released', async () => {
  const checks = [true, true, false, false]
  const sleeps: number[] = []
  let now = 0
  await waitForProductionPortsFree(
    productionPortTargets({ http: 41000, https: 41001 }),
    {
      check: async () => checks.shift() ?? false,
      timeoutMs: 100,
      pollMs: 10,
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms)
        now += ms
      },
    },
  )
  expect(sleeps).toEqual([10])
})

test('waitForProductionPortsFree names ports that stay busy past the timeout', async () => {
  let now = 0
  await expect(
    waitForProductionPortsFree(
      productionPortTargets({ http: 41000, https: 41001 }),
      {
        check: async () => true,
        timeoutMs: 20,
        pollMs: 10,
        now: () => now,
        sleep: async (ms) => {
          now += ms
        },
      },
    ),
  ).rejects.toThrow(
    'Ports still in use after production stack cleanup: HTTP 127.0.0.1:41000, HTTPS 127.0.0.1:41001',
  )
})
