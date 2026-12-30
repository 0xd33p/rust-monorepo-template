import { expect, test } from 'bun:test'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { runChecks } from './command'

const root = '/tmp/example'
const ok: CommandResult = { status: 0, stdout: '', stderr: '' }
const databaseUrl = 'postgres://starter:starter@127.0.0.1:5432/starter'

function fakeRunner(options: {
  failOn?: string
  result?: CommandResult
} = {}) {
  const specs: CommandSpec[] = []
  return {
    specs,
    runCommand: async (spec: CommandSpec): Promise<CommandResult> => {
      specs.push(spec)
      if (options.failOn === spec.name) {
        return options.result ?? { status: 1, stdout: '', stderr: 'boom' }
      }
      return ok
    },
  }
}

function baseOptions(runner: ReturnType<typeof fakeRunner>) {
  const lines: string[] = []
  return {
    lines,
    options: {
      mode: 'fast' as const,
      root,
      processEnv: { PATH: '/usr/bin' },
      envContent: null,
      probeSqlx: () => ({ available: true, version: '0.9.1' }),
      runCommand: runner.runCommand,
      log: (line: string) => lines.push(line),
    },
  }
}

test('fast check runs every step and logs start and result', async () => {
  const runner = fakeRunner()
  const { options, lines } = baseOptions(runner)
  await runChecks(options)
  expect(runner.specs.map((spec) => spec.name)).toEqual([
    'backend format',
    'backend product tests',
    'frontend lint',
    'frontend typecheck',
    'frontend unit tests',
  ])
  expect(lines).toContain('> cargo fmt --all -- --check')
  expect(lines).toContain('[check] backend format...')
  expect(lines).toContain('[check] backend format: passed')
  expect(lines).toContain('[check] frontend unit tests: passed')
})

test('a failing step stops the run, names the step and command, and skips later steps', async () => {
  const runner = fakeRunner({
    failOn: 'frontend typecheck',
    result: { status: 2, stdout: 'error TS2322', stderr: '' },
  })
  const { options, lines } = baseOptions(runner)
  let message = ''
  try {
    await runChecks(options)
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Check step "frontend typecheck" failed:')
  expect(message).toContain('bun run typecheck')
  expect(message).toContain('error TS2322')
  expect(runner.specs.map((spec) => spec.name)).toEqual([
    'backend format',
    'backend product tests',
    'frontend lint',
    'frontend typecheck',
  ])
  expect(lines).not.toContain('[check] frontend typecheck: passed')
  expect(lines).not.toContain('[check] frontend unit tests...')
})

test('full check runs sqlx prepare check with resolved live database env', async () => {
  const runner = fakeRunner()
  const { options } = baseOptions(runner)
  await runChecks({
    ...options,
    mode: 'full',
    processEnv: { PATH: '/usr/bin', SQLX_OFFLINE: 'true' },
    envContent: `DATABASE_URL=${databaseUrl}\n`,
  })
  expect(runner.specs.map((spec) => spec.name)).toEqual([
    'backend format',
    'backend clippy',
    'backend tests',
    'check',
    'frontend lint',
    'frontend typecheck',
    'frontend unit tests',
    'frontend build',
    'root tests',
  ])
  const sqlxSpec = runner.specs.find((spec) => spec.name === 'check')
  expect(sqlxSpec).toEqual({
    name: 'check',
    command: 'cargo',
    args: ['sqlx', 'prepare', '--check', '--', '--all-features'],
    cwd: '/tmp/example/backend',
    env: {
      PATH: '/usr/bin',
      SQLX_OFFLINE: 'false',
      DATABASE_URL: databaseUrl,
    },
  })
  for (const spec of runner.specs) {
    if (spec.name !== 'check') {
      expect(spec.env?.SQLX_OFFLINE).toBe('true')
    }
  }
})

test('full check fails with the step named when sqlx-cli is missing', async () => {
  const runner = fakeRunner()
  const { options } = baseOptions(runner)
  let message = ''
  try {
    await runChecks({
      ...options,
      mode: 'full',
      probeSqlx: () => ({ available: false, error: 'not found' }),
      envContent: `DATABASE_URL=${databaseUrl}\n`,
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Check step "sqlx prepare check" failed:')
  expect(message).toContain('sqlx-cli is not installed')
  expect(runner.specs.map((spec) => spec.name)).not.toContain('check')
  expect(runner.specs.map((spec) => spec.name)).not.toContain('frontend lint')
})

test('full check fails with the step named when the sqlx cache is stale', async () => {
  const runner = fakeRunner({
    failOn: 'check',
    result: {
      status: 1,
      stdout: '',
      stderr: 'error: prepare check failed: query file missing',
    },
  })
  const { options } = baseOptions(runner)
  let message = ''
  try {
    await runChecks({
      ...options,
      mode: 'full',
      envContent: `DATABASE_URL=${databaseUrl}\n`,
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Check step "sqlx prepare check" failed:')
  expect(message).toContain('Regenerate it with `bun run db:prepare`')
  expect(runner.specs.map((spec) => spec.name)).not.toContain('frontend lint')
})

test('full check fails with the step named when DATABASE_URL is missing', async () => {
  const runner = fakeRunner()
  const { options } = baseOptions(runner)
  let message = ''
  try {
    await runChecks({ ...options, mode: 'full' })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Check step "sqlx prepare check" failed:')
  expect(message).toContain('DATABASE_URL is not set')
  expect(runner.specs.map((spec) => spec.name)).not.toContain('check')
})
