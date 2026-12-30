import {
  describeFailure,
  outputTail,
  type CommandResult,
} from './command-runner'
import type { CommandSpec } from './command-specs'
import { parseEnvValue } from './env'
import { repoPaths, repoRoot } from './repo'
import type { Probe } from './tools'

export type DbTask = 'migrate' | 'prepare' | 'check'

export const sqlxInstallCommand =
  'cargo install sqlx-cli --version 0.9.1 --locked --no-default-features --features postgres,rustls'

export interface ResolvedDatabase {
  url: string
  target: string
}

export interface DatabaseFailureContext {
  task: DbTask
  target: string
  rerun?: string
}

export interface DatabaseTaskOptions {
  root?: string
  processEnv?: NodeJS.ProcessEnv
  envContent: string | null
  probeSqlx: () => Probe
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  onCommand?: (spec: CommandSpec) => void
}

const missingDatabaseUrlMessage =
  'DATABASE_URL is not set. Set DATABASE_URL in the environment or in backend/.env (run bun run setup to create backend/.env from the example).'

const invalidDatabaseUrlMessage =
  'DATABASE_URL is not a valid PostgreSQL connection URL. Expected a value like postgres://starter:starter@127.0.0.1:5432/starter in the environment or backend/.env.'

const sqlxMissingOutput = /no such (?:command|subcommand):?\s+[`'"]?sqlx/i
const connectionFailureOutput =
  /(error communicating with database|connection refused|failed to connect|could not connect|error connecting|name or service not known|connection timed out|timeout expired|database ".*" does not exist)/i
const authenticationFailureOutput =
  /(password authentication failed|role ".*" does not exist|authentication failed)/i
const prepareCheckFailureOutput = /prepare check failed/i

export function parseDbTask(value: string | undefined): DbTask {
  if (value === 'migrate' || value === 'prepare' || value === 'check') {
    return value
  }
  throw new Error(
    `Unknown db task "${value ?? ''}". Run one of: bun run db:migrate, bun run db:prepare, or bun run db:check.`,
  )
}

export function validateDatabaseUrl(value: string): URL {
  const trimmed = value.trim()
  if (!trimmed) {
    throw new Error(missingDatabaseUrlMessage)
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error(invalidDatabaseUrlMessage)
  }
  if (
    (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') ||
    (!url.hostname && !url.searchParams.get('host'))
  ) {
    throw new Error(invalidDatabaseUrlMessage)
  }
  return url
}

export function databaseTarget(url: URL): string {
  const host = url.host || url.searchParams.get('host') || 'configured database'
  const path = url.pathname === '/' ? '' : url.pathname
  return `${host}${path}`
}

function resolveUrlValue(value: string | null | undefined): ResolvedDatabase | null {
  const trimmed = value?.trim()
  if (!trimmed) {
    return null
  }
  const url = validateDatabaseUrl(trimmed)
  return { url: trimmed, target: databaseTarget(url) }
}

export function resolveDatabaseUrl(
  processEnv: NodeJS.ProcessEnv,
  envContent: string | null,
): ResolvedDatabase {
  const resolved =
    resolveUrlValue(processEnv.DATABASE_URL) ??
    resolveUrlValue(
      envContent ? parseEnvValue(envContent, 'DATABASE_URL') : null,
    )
  if (!resolved) {
    throw new Error(missingDatabaseUrlMessage)
  }
  return resolved
}

export function databaseCommandEnv(
  processEnv: NodeJS.ProcessEnv,
  databaseUrl: string,
): NodeJS.ProcessEnv {
  return {
    ...processEnv,
    DATABASE_URL: databaseUrl,
    SQLX_OFFLINE: 'false',
  }
}

export function assertSqlxAvailable(probe: Probe): void {
  if (!probe.available) {
    throw new Error(
      `sqlx-cli is not installed or not on PATH. Install it with:\n  ${sqlxInstallCommand}`,
    )
  }
}

function sqlxCommand(
  name: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): CommandSpec {
  return { name, command: 'cargo', args, cwd, env }
}

export function sqlxCommands(
  root: string,
  task: DbTask,
  env: NodeJS.ProcessEnv,
): CommandSpec[] {
  const backendDir = repoPaths(root).backendDir
  const migrate = sqlxCommand(
    'migrate',
    ['sqlx', 'migrate', 'run'],
    backendDir,
    env,
  )
  const prepare = sqlxCommand(
    'prepare',
    ['sqlx', 'prepare', '--', '--all-features'],
    backendDir,
    env,
  )
  const check = sqlxCommand(
    'check',
    ['sqlx', 'prepare', '--check', '--', '--all-features'],
    backendDir,
    env,
  )
  if (task === 'migrate') {
    return [migrate]
  }
  if (task === 'prepare') {
    return [migrate, prepare]
  }
  return [check]
}

export function formatDatabaseFailure(
  spec: CommandSpec,
  result: CommandResult,
  context: DatabaseFailureContext,
): string {
  const output = `${result.stderr}\n${result.stdout}`
  const tail = outputTail(result)
  const detail = tail ? `\n${tail}` : ''
  const rerun = context.rerun ?? `bun run db:${context.task}`
  if (sqlxMissingOutput.test(output)) {
    return `sqlx-cli is not installed or not on PATH. Install it with:\n  ${sqlxInstallCommand}${detail}`
  }
  if (prepareCheckFailureOutput.test(output)) {
    return `SQLx offline cache does not match the checked queries. Regenerate it with \`bun run db:prepare\`, review \`git diff backend/.sqlx\`, and commit the regenerated cache.${detail}`
  }
  if (authenticationFailureOutput.test(output)) {
    return `PostgreSQL rejected the DATABASE_URL credentials for ${context.target}. Check DATABASE_URL in the environment or backend/.env, then rerun ${rerun}.${detail}`
  }
  if (connectionFailureOutput.test(output)) {
    return `Could not connect to PostgreSQL at ${context.target}. Start the development database with \`bun run setup\` or \`docker compose up -d --wait postgres\`, check that DATABASE_URL points to an existing database, then rerun ${rerun}.${detail}`
  }
  return describeFailure(spec, result)
}

export async function runDatabaseTask(
  task: DbTask,
  options: DatabaseTaskOptions,
): Promise<void> {
  assertSqlxAvailable(options.probeSqlx())
  const processEnv = options.processEnv ?? process.env
  const database = resolveDatabaseUrl(processEnv, options.envContent)
  const env = databaseCommandEnv(processEnv, database.url)
  const specs = sqlxCommands(options.root ?? repoRoot, task, env)
  for (const spec of specs) {
    options.onCommand?.(spec)
    const result = await options.runCommand(spec)
    if (result.status !== 0) {
      throw new Error(
        formatDatabaseFailure(spec, result, {
          task,
          target: database.target,
        }),
      )
    }
  }
}
