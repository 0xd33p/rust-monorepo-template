import { expect, test } from 'bun:test'
import { formatBenchmark, formatDuration } from './format'
import type { BenchmarkResult } from './types'

const metadata = {
  recordedAt: '2026-12-31T10:20:30Z',
  platform: 'linux',
  kernel: '6.12.4',
  arch: 'x64',
  cpuModel: 'Example CPU 9000',
  cpuCores: 16,
  memoryGiB: 62.5,
  bunVersion: '1.4.5',
  rustVersion: '1.94.0',
  dockerVersion: '29.1.0',
}

test('formatDuration renders milliseconds, seconds, and minutes', () => {
  expect(formatDuration(0)).toBe('0ms')
  expect(formatDuration(999.4)).toBe('999ms')
  expect(formatDuration(1_000)).toBe('1.00s')
  expect(formatDuration(12_345)).toBe('12.35s')
  expect(formatDuration(60_000)).toBe('1m 0.0s')
  expect(formatDuration(90_500)).toBe('1m 30.5s')
})

test('formatDuration rejects invalid values', () => {
  expect(() => formatDuration(-1)).toThrow('Invalid duration -1')
  expect(() => formatDuration(Number.NaN)).toThrow('Invalid duration NaN')
})

test('formatBenchmark prints metadata, inner-loop steps, explicit frontend unit test time, and onboarding phases', () => {
  const result: BenchmarkResult = {
    metadata,
    innerLoop: {
      warmupMs: 1_500,
      totalMs: 12_340,
      steps: [
        { name: 'backend format', ms: 300 },
        { name: 'backend product tests', ms: 8_000 },
        { name: 'frontend lint', ms: 400 },
        { name: 'frontend typecheck', ms: 1_200 },
        { name: 'frontend unit tests', ms: 900 },
      ],
      frontendUnitTestsMs: 900,
    },
    onboarding: {
      setupMs: 20_000,
      migrateMs: 1_500,
      devReadyMs: 44_000,
      totalMs: 65_500,
      ports: {
        backend: 3000,
        frontend: 5173,
        postgres: 61001,
        mailpitSmtp: 61002,
        mailpitHttp: 61003,
      },
      conditions: ['fresh temporary copy', 'warm caches'],
    },
  }
  const text = formatBenchmark(result)
  expect(text).toContain('Benchmark recorded 2026-12-31T10:20:30Z')
  expect(text).toContain(
    'Machine: linux 6.12.4 x64, Example CPU 9000, 16 cores, 62.5 GiB RAM',
  )
  expect(text).toContain('Versions: bun 1.4.5, rustc 1.94.0, Docker 29.1.0')
  expect(text).toContain('Inner loop (warm):')
  expect(text).toContain('bun run check:fast total: 12.34s')
  expect(text).toContain('warm-up bun run check:fast: 1.50s')
  expect(text).toContain('backend product tests: 8.00s')
  expect(text).toContain('frontend unit tests: 900ms')
  expect(text).toContain('frontend unit test duration: 900ms')
  expect(text).toContain(
    'Onboarding (temporary copy, setup + migrate + dev readiness):',
  )
  expect(text).toContain('setup (bun run setup): 20.00s')
  expect(text).toContain('migrate (bun run db:migrate): 1.50s')
  expect(text).toContain(
    'dev readiness (/api/health + frontend): 44.00s',
  )
  expect(text).toContain('setup to running product: 1m 5.5s')
  expect(text).toContain(
    'ports: backend 3000, frontend 5173, postgres 61001, mailpit smtp 61002, mailpit http 61003',
  )
  expect(text).toContain('    - fresh temporary copy')
  expect(text).toContain('    - warm caches')
})

test('formatBenchmark reports unmeasured sections explicitly', () => {
  const text = formatBenchmark({
    metadata,
    innerLoop: null,
    onboarding: null,
  })
  expect(text).toContain('Inner loop: not measured')
  expect(text).toContain('Onboarding: not measured')
})
