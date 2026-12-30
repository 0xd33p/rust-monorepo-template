import { expect, test } from 'bun:test'
import { measureOnboarding, onboardingConditions } from './onboarding'
import type {
  DevSession,
  OnboardingPorts,
  OnboardingWorkspace,
} from './types'

const ports: OnboardingPorts = {
  backend: 3000,
  frontend: 5173,
  postgres: 61001,
  mailpitSmtp: 61002,
  mailpitHttp: 61003,
}

function fakeWorkspace(calls: string[], options: {
  cleanupError?: Error
} = {}): OnboardingWorkspace {
  return {
    root: '/tmp/benchmark-copy',
    projectName: 'benchmark-1',
    ports,
    env: {},
    healthUrl: 'http://127.0.0.1:3000/api/health',
    frontendUrl: 'http://127.0.0.1:5173',
    cleanup: async () => {
      calls.push('cleanup')
      if (options.cleanupError) {
        throw options.cleanupError
      }
    },
  }
}

function devSession(calls: string[], options: { stopError?: Error } = {}): DevSession {
  return {
    stop: async () => {
      calls.push('stop')
      if (options.stopError) {
        throw options.stopError
      }
    },
  }
}

test('measureOnboarding records setup, migrate, and dev readiness durations and cleans up in order', async () => {
  const calls: string[] = []
  let clock = 100
  const lines: string[] = []
  const result = await measureOnboarding({
    prepare: async () => fakeWorkspace(calls),
    runSetup: async () => {
      calls.push('setup')
      clock += 1_500
    },
    runMigrate: async () => {
      calls.push('migrate')
      clock += 500
    },
    startDev: async () => {
      calls.push('dev')
      clock += 2_500
      return devSession(calls)
    },
    now: () => clock,
    log: (line) => lines.push(line),
  })
  expect(result).toEqual({
    setupMs: 1_500,
    migrateMs: 500,
    devReadyMs: 2_500,
    totalMs: 4_500,
    ports,
    conditions: onboardingConditions,
  })
  expect(calls).toEqual(['setup', 'migrate', 'dev', 'stop', 'cleanup'])
  expect(lines).toContain('[benchmark] onboarding setup: 1.50s')
})

test('measureOnboarding cleans up the workspace when setup fails', async () => {
  const calls: string[] = []
  await expect(
    measureOnboarding({
      prepare: async () => fakeWorkspace(calls),
      runSetup: async () => {
        calls.push('setup')
        throw new Error('setup exploded')
      },
      runMigrate: async () => {
        calls.push('migrate')
      },
      startDev: async () => {
        calls.push('dev')
        return devSession(calls)
      },
      now: () => 0,
    }),
  ).rejects.toThrow('setup exploded')
  expect(calls).toEqual(['setup', 'cleanup'])
})

test('measureOnboarding cleans up the workspace when dev readiness fails', async () => {
  const calls: string[] = []
  await expect(
    measureOnboarding({
      prepare: async () => fakeWorkspace(calls),
      runSetup: async () => {
        calls.push('setup')
      },
      runMigrate: async () => {
        calls.push('migrate')
      },
      startDev: async () => {
        calls.push('dev')
        throw new Error('dev not ready')
      },
      now: () => 0,
    }),
  ).rejects.toThrow('dev not ready')
  expect(calls).toEqual(['setup', 'migrate', 'dev', 'cleanup'])
})

test('measureOnboarding stops dev before cleaning the workspace even when dev stop fails', async () => {
  const calls: string[] = []
  await expect(
    measureOnboarding({
      prepare: async () => fakeWorkspace(calls),
      runSetup: async () => {
        calls.push('setup')
      },
      runMigrate: async () => {
        calls.push('migrate')
      },
      startDev: async () => {
        calls.push('dev')
        return devSession(calls, { stopError: new Error('stop failed') })
      },
      now: () => 0,
    }),
  ).rejects.toThrow('Onboarding cleanup failed: stop failed')
  expect(calls).toEqual(['setup', 'migrate', 'dev', 'stop', 'cleanup'])
})

test('measureOnboarding preserves the measurement failure and logs cleanup errors', async () => {
  const calls: string[] = []
  const lines: string[] = []
  await expect(
    measureOnboarding({
      prepare: async () => fakeWorkspace(calls, {
        cleanupError: new Error('cleanup failed'),
      }),
      runSetup: async () => {
        calls.push('setup')
        throw new Error('setup failed')
      },
      runMigrate: async () => {
        calls.push('migrate')
      },
      startDev: async () => devSession(calls),
      now: () => 0,
      log: (line) => lines.push(line),
    }),
  ).rejects.toThrow('setup failed')
  expect(calls).toEqual(['setup', 'cleanup'])
  expect(lines).toContain('[benchmark] cleanup error: cleanup failed')
})
