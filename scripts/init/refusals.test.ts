import { rm } from 'node:fs/promises'
import { expect, test } from 'bun:test'
import { runInit } from './command'
import { initUsage } from './flags'
import {
  commandLines,
  createFixture,
  createHybridRunner,
  snapshot,
  writeText,
} from './test-support'

const envContent =
  'DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter\n'

interface CaseOptions {
  argv?: string[]
  processEnv?: NodeJS.ProcessEnv
  env?: string | null
  sqlxAvailable?: boolean
  databaseAvailable?: boolean
  withNotes?: boolean
  prepare?: (root: string) => Promise<void>
}

async function expectRefusal(
  options: CaseOptions,
  expected: string[],
): Promise<{ root: string; lines: string[]; message: string }> {
  const root = await createFixture({ withNotes: options.withNotes })
  const before = await snapshot(root)
  if (options.prepare) {
    await options.prepare(root)
  }
  const beforeRefusal = await snapshot(root)
  const runner = createHybridRunner({
    root,
    databaseAvailable: options.databaseAvailable,
  })
  let message = ''
  try {
    await runInit({
      root,
      argv: options.argv ?? [],
      processEnv: options.processEnv ?? {},
      envContent: options.env === undefined ? envContent : options.env,
      probeSqlx: () =>
        options.sqlxAvailable === false
          ? { available: false, error: 'not found' }
          : { available: true, version: '0.9.1' },
      runCommand: runner.runCommand,
      now: new Date('2026-12-30T11:00:00Z'),
    })
  } catch (error) {
    message = (error as Error).message
  }
  const after = await snapshot(root)
  expect([...after]).toEqual([...beforeRefusal])
  expect(before.size).toBeGreaterThan(0)
  expect(message).toBeTruthy()
  for (const text of expected) {
    expect(message).toContain(text)
  }
  await rm(root, { recursive: true, force: true })
  return { root, lines: commandLines(runner.specs), message }
}

test('init refuses a dirty worktree before changing files', async () => {
  const result = await expectRefusal(
    {
      prepare: async (root) => {
        await writeText(root, 'scratch.txt', 'untracked\n')
      },
    },
    ['Working tree is not clean', 'scratch.txt', 'bun run init'],
  )
  expect(result.lines).toEqual([])
})

test('init refuses an already initialized product without Notes', async () => {
  const result = await expectRefusal(
    { withNotes: false },
    ['Notes sample is not present', 'already initialized'],
  )
  expect(result.lines).toEqual([])
})

test('init refuses when sqlx-cli is missing', async () => {
  const result = await expectRefusal(
    { sqlxAvailable: false },
    ['sqlx-cli is not installed', 'cargo install sqlx-cli --version 0.9.1'],
  )
  expect(result.lines).toEqual([])
})

test('init refuses missing and invalid DATABASE_URL', async () => {
  const missing = await expectRefusal(
    { processEnv: {}, env: 'BIND_ADDR=127.0.0.1:3000\n' },
    ['DATABASE_URL is not set', 'backend/.env', 'bun run setup'],
  )
  expect(missing.lines).toEqual([])

  const invalid = await expectRefusal(
    {
      processEnv: {
        DATABASE_URL: 'mysql://user:topsecret@127.0.0.1:3306/app',
      },
    },
    ['DATABASE_URL is not a valid PostgreSQL', 'postgres://'],
  )
  expect(invalid.message).not.toContain('topsecret')
  expect(invalid.lines).toEqual([])

  const nullEnv = await expectRefusal(
    { processEnv: {}, env: null },
    ['DATABASE_URL is not set'],
  )
  expect(nullEnv.lines).toEqual([])
})

test('init refuses an unreachable database without running migrations', async () => {
  const result = await expectRefusal(
    {
      processEnv: {
        DATABASE_URL: 'postgres://starter:topsecret@127.0.0.1:5432/starter',
      },
      databaseAvailable: false,
    },
    [
      'Could not connect to PostgreSQL at 127.0.0.1:5432/starter',
      'docker compose up -d --wait postgres',
      'bun run init',
    ],
  )
  expect(result.message).not.toContain('topsecret')
  expect(result.lines).toEqual(['cargo sqlx migrate info'])
})

test('init refuses invalid flags before touching Git or files', async () => {
  const result = await expectRefusal(
    { argv: ['--slug', 'orders'] },
    ['Unknown argument "--slug"', initUsage],
  )
  expect(result.lines).toEqual([])
})

test('init rejects an invalid route value with usage and no changes', async () => {
  const result = await expectRefusal(
    { argv: ['--route', '/login'] },
    ['Product route /login is reserved', initUsage],
  )
  expect(result.lines).toEqual([])
})


