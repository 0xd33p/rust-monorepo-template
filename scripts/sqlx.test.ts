import { expect, test } from 'bun:test'
import type { CommandResult } from './command-runner'
import type { CommandSpec } from './command-specs'
import {
  assertSqlxAvailable,
  databaseCommandEnv,
  formatDatabaseFailure,
  parseDbTask,
  resolveDatabaseUrl,
  runDatabaseTask,
  sqlxCommands,
} from './sqlx'
import { sqlxInstallCommand } from './optional-tools'

test('parseDbTask accepts only the three documented tasks', () => {
  expect(parseDbTask('migrate')).toBe('migrate')
  expect(parseDbTask('prepare')).toBe('prepare')
  expect(parseDbTask('check')).toBe('check')
  expect(() => parseDbTask('reset')).toThrow('Unknown db task')
  expect(() => parseDbTask(undefined)).toThrow('Unknown db task')
})

test('resolveDatabaseUrl uses the process environment before backend/.env', () => {
  const content = [
    'BIND_ADDR=127.0.0.1:3000',
    'DATABASE_URL=postgres://file:secret@127.0.0.1:5432/file_db',
  ].join('\n')
  expect(
    resolveDatabaseUrl(
      { DATABASE_URL: 'postgres://user:pass@db.example:5432/app' },
      content,
    ),
  ).toEqual({
    url: 'postgres://user:pass@db.example:5432/app',
    target: 'db.example:5432/app',
  })
  expect(resolveDatabaseUrl({}, content)).toEqual({
    url: 'postgres://file:secret@127.0.0.1:5432/file_db',
    target: '127.0.0.1:5432/file_db',
  })
})

test('resolveDatabaseUrl fails clearly when DATABASE_URL is missing or empty', () => {
  for (const env of [{}, { DATABASE_URL: '   ' }]) {
    let message = ''
    try {
      resolveDatabaseUrl(env, 'BIND_ADDR=127.0.0.1:3000\n')
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('DATABASE_URL is not set')
    expect(message).toContain('backend/.env')
    expect(message).toContain('bun run setup')
  }
  expect(() => resolveDatabaseUrl({}, null)).toThrow('DATABASE_URL is not set')
})

test('resolveDatabaseUrl rejects malformed and non-PostgreSQL URLs without echoing credentials', () => {
  const invalid = [
    'not-a-database-url',
    'mysql://user:topsecret@127.0.0.1:3306/app',
    'postgres://starter:topsecret@/starter',
  ]
  for (const value of invalid) {
    let message = ''
    try {
      resolveDatabaseUrl({ DATABASE_URL: value }, null)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('DATABASE_URL is not a valid PostgreSQL')
    expect(message).toContain('postgres://')
    expect(message).not.toContain('topsecret')
  }
})

test('databaseCommandEnv forces live-database compilation without mutating the parent env', () => {
  const parent = { PATH: '/usr/bin', SQLX_OFFLINE: 'true' }
  const env = databaseCommandEnv(
    parent,
    'postgres://starter:starter@127.0.0.1:5432/starter',
  )
  expect(env).toEqual({
    PATH: '/usr/bin',
    DATABASE_URL: 'postgres://starter:starter@127.0.0.1:5432/starter',
    SQLX_OFFLINE: 'false',
  })
  expect(parent.SQLX_OFFLINE).toBe('true')
})

test('db commands run from backend with the documented SQLx arguments', () => {
  const env = { DATABASE_URL: 'postgres://starter:starter@127.0.0.1:5432/starter' }
  expect(sqlxCommands('/tmp/example', 'migrate', env)).toEqual([
    {
      name: 'migrate',
      command: 'cargo',
      args: ['sqlx', 'migrate', 'run'],
      cwd: '/tmp/example/backend',
      env,
    },
  ])
  expect(
    sqlxCommands('/tmp/example', 'prepare', env).map((spec) => spec.args),
  ).toEqual([
    ['sqlx', 'migrate', 'run'],
    ['sqlx', 'prepare', '--', '--all-features'],
  ])
  expect(sqlxCommands('/tmp/example', 'check', env)).toEqual([
    {
      name: 'check',
      command: 'cargo',
      args: ['sqlx', 'prepare', '--check', '--', '--all-features'],
      cwd: '/tmp/example/backend',
      env,
    },
  ])
})

test('a missing sqlx-cli fails with the documented install command before running anything', async () => {
  expect(() => assertSqlxAvailable({ available: false })).toThrow(
    sqlxInstallCommand,
  )
  let ran = false
  await expect(
    runDatabaseTask('migrate', {
      root: '/tmp/example',
      processEnv: {
        DATABASE_URL: 'postgres://starter:starter@127.0.0.1:5432/starter',
      },
      envContent: null,
      probeSqlx: () => ({ available: false, error: 'not found' }),
      runCommand: async () => {
        ran = true
        return { status: 0, stdout: '', stderr: '' }
      },
    }),
  ).rejects.toThrow(
    'cargo install sqlx-cli --version 0.9.1 --locked --no-default-features --features postgres,rustls',
  )
  expect(ran).toBe(false)
})

test('db:prepare migrates then regenerates the cache with resolved DATABASE_URL', async () => {
  const specs: CommandSpec[] = []
  await runDatabaseTask('prepare', {
    root: '/tmp/example',
    processEnv: { PATH: '/usr/bin' },
    envContent:
      'DATABASE_URL="postgres://file:secret@127.0.0.1:5432/starter"\n',
    probeSqlx: () => ({ available: true, version: '0.9.1' }),
    runCommand: async (spec) => {
      specs.push(spec)
      return { status: 0, stdout: '', stderr: '' }
    },
  })
  expect(specs.map((spec) => spec.args)).toEqual([
    ['sqlx', 'migrate', 'run'],
    ['sqlx', 'prepare', '--', '--all-features'],
  ])
  for (const spec of specs) {
    expect(spec.command).toBe('cargo')
    expect(spec.cwd).toBe('/tmp/example/backend')
    expect(spec.env?.DATABASE_URL).toBe(
      'postgres://file:secret@127.0.0.1:5432/starter',
    )
    expect(spec.env?.SQLX_OFFLINE).toBe('false')
    expect(spec.env?.PATH).toBe('/usr/bin')
  }
})

test('an unavailable database fails with an actionable message and no credentials', async () => {
  let message = ''
  try {
    await runDatabaseTask('migrate', {
      root: '/tmp/example',
      processEnv: {
        DATABASE_URL: 'postgres://starter:topsecret@127.0.0.1:5432/starter',
      },
      envContent: null,
      probeSqlx: () => ({ available: true }),
      runCommand: async () => ({
        status: 1,
        stdout: '',
        stderr:
          'error communicating with database: Connection refused (os error 111)',
      }),
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain(
    'Could not connect to PostgreSQL at 127.0.0.1:5432/starter',
  )
  expect(message).toContain('docker compose up -d --wait postgres')
  expect(message).toContain('bun run db:migrate')
  expect(message).not.toContain('topsecret')
})

test('a failed cache check points to db:prepare and a missing sqlx output names the install command', async () => {
  await expect(
    runDatabaseTask('check', {
      root: '/tmp/example',
      processEnv: {
        DATABASE_URL: 'postgres://starter:starter@127.0.0.1:5432/starter',
      },
      envContent: null,
      probeSqlx: () => ({ available: true }),
      runCommand: async () => ({
        status: 1,
        stdout: '',
        stderr:
          'prepare check failed: one or more query files differ (query-123.json); you should re-run sqlx prepare',
      }),
    }),
  ).rejects.toThrow('Regenerate it with `bun run db:prepare`')

  const spec: CommandSpec = {
    name: 'migrate',
    command: 'cargo',
    args: ['sqlx', 'migrate', 'run'],
    cwd: '/tmp/example/backend',
  }
  const result: CommandResult = {
    status: 1,
    stdout: '',
    stderr: "error: no such command: `sqlx`",
  }
  expect(
    formatDatabaseFailure(spec, result, {
      task: 'migrate',
      target: '127.0.0.1:5432/starter',
    }),
  ).toContain(sqlxInstallCommand)
})
