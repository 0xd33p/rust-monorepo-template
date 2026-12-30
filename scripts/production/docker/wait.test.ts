import { expect, test } from 'bun:test'
import {
  evaluateProductionStack,
  waitForProductionStack,
} from './wait'

const healthy = { status: 'running', exitCode: 0, health: 'healthy' }
const exited = { status: 'exited', exitCode: 0, health: null }

test('evaluateProductionStack reports ready only when services are healthy and migrate exited zero', () => {
  expect(
    evaluateProductionStack({
      postgres: healthy,
      migrate: exited,
      backend: healthy,
      web: healthy,
    }),
  ).toEqual({
    kind: 'ready',
    summary: 'postgres=running/healthy migrate=exited/0 backend=running/healthy web=running/healthy',
  })
})

test('evaluateProductionStack stays pending while services are missing or starting', () => {
  expect(
    evaluateProductionStack({
      postgres: healthy,
      migrate: { status: 'exited', exitCode: 0, health: null },
      backend: null,
      web: {
        status: 'running',
        exitCode: 0,
        health: 'starting',
      },
    }).kind,
  ).toBe('pending')
  expect(
    evaluateProductionStack({
      postgres: healthy,
      migrate: { status: 'running', exitCode: 0, health: null },
      backend: healthy,
      web: healthy,
    }).kind,
  ).toBe('pending')
})

test('evaluateProductionStack fails on unhealthy services and failed migrations', () => {
  const unhealthy = evaluateProductionStack({
    postgres: healthy,
    migrate: exited,
    backend: healthy,
    web: { status: 'running', exitCode: 0, health: 'unhealthy' },
  })
  expect(unhealthy.kind).toBe('failed')
  if (unhealthy.kind === 'failed') {
    expect(unhealthy.reason).toContain('web is running/unhealthy')
  }
  const migration = evaluateProductionStack({
    postgres: healthy,
    migrate: { status: 'exited', exitCode: 1, health: null },
    backend: healthy,
    web: healthy,
  })
  expect(migration.kind).toBe('failed')
  if (migration.kind === 'failed') {
    expect(migration.reason).toContain('migrate exited with code 1')
  }
})

test('waitForProductionStack returns ready evidence after polling', async () => {
  const states = [
    {
      postgres: healthy,
      migrate: { status: 'running', exitCode: 0, health: null },
      backend: null,
      web: null,
    },
    {
      postgres: healthy,
      migrate: exited,
      backend: healthy,
      web: healthy,
    },
  ]
  let now = 0
  const sleeps: number[] = []
  const summary = await waitForProductionStack({
    readState: async (service) => {
      const current = states[0]
      return current[service]
    },
    timeoutMs: 100,
    pollMs: 10,
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms)
      now += ms
      if (states.length > 1) {
        states.shift()
      }
    },
  })
  expect(summary).toContain('postgres=running/healthy')
  expect(sleeps).toEqual([10])
})

test('waitForProductionStack fails fast on unhealthy state and times out when pending', async () => {
  await expect(
    waitForProductionStack({
      readState: async (service) =>
        service === 'migrate'
          ? { status: 'exited', exitCode: 2, health: null }
          : healthy,
      timeoutMs: 100,
      pollMs: 10,
      now: () => 0,
      sleep: async () => undefined,
    }),
  ).rejects.toThrow('migrate exited with code 2')
  let now = 0
  await expect(
    waitForProductionStack({
      readState: async () => null,
      timeoutMs: 20,
      pollMs: 10,
      now: () => now,
      sleep: async (ms) => {
        now += ms
      },
    }),
  ).rejects.toThrow('Production stack did not become healthy within 20ms')
})
