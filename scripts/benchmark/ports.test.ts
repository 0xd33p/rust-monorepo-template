import { expect, test } from 'bun:test'
import {
  allocateDistinctPorts,
  assertBenchmarkPortsFree,
  onboardingPortTargets,
} from './ports'

test('allocateDistinctPorts skips reserved and duplicate ports', async () => {
  const values = [3000, 5173, 6000, 6000, 6001, 6002]
  const ports = await allocateDistinctPorts(
    3,
    async () => values.shift() ?? 1,
    [3000, 5173],
    10,
  )
  expect(ports).toEqual([6000, 6001, 6002])
})

test('allocateDistinctPorts fails when it cannot find enough distinct ports', async () => {
  await expect(
    allocateDistinctPorts(2, async () => 6000, [], 3),
  ).rejects.toThrow('Could not allocate 2 distinct free ports.')
  await expect(
    allocateDistinctPorts(1, async () => 0),
  ).rejects.toThrow('Allocated an invalid port: 0')
})

test('assertBenchmarkPortsFree names the occupied port and refuses to continue', async () => {
  const checked: Array<[string, number]> = []
  await expect(
    assertBenchmarkPortsFree(
      [
        { label: 'backend', host: '127.0.0.1', port: 3000 },
        { label: 'frontend', host: '127.0.0.1', port: 5173 },
      ],
      async (host, port) => {
        checked.push([host, port])
        return port === 5173
      },
    ),
  ).rejects.toThrow(
    'frontend port 127.0.0.1:5173 is already in use. Stop the process listening on that port and rerun bun run benchmark.',
  )
  expect(checked).toEqual([
    ['127.0.0.1', 3000],
    ['127.0.0.1', 5173],
  ])
})

test('assertBenchmarkPortsFree resolves when every port is free', async () => {
  await expect(
    assertBenchmarkPortsFree(
      [{ label: 'backend', host: '127.0.0.1', port: 3000 }],
      async () => false,
    ),
  ).resolves.toBeUndefined()
})

test('onboardingPortTargets covers all five onboarding ports', () => {
  expect(
    onboardingPortTargets({
      backend: 3000,
      frontend: 5173,
      postgres: 61001,
      mailpitSmtp: 61002,
      mailpitHttp: 61003,
    }),
  ).toEqual([
    { label: 'backend', host: '127.0.0.1', port: 3000 },
    { label: 'frontend', host: '127.0.0.1', port: 5173 },
    { label: 'postgres', host: '127.0.0.1', port: 61001 },
    { label: 'mailpit smtp', host: '127.0.0.1', port: 61002 },
    { label: 'mailpit http', host: '127.0.0.1', port: 61003 },
  ])
})
