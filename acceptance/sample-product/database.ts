import { existsSync, readFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { run } from './command'

function envDatabaseUrl(envPath: string): string | undefined {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }
    const match = trimmed.match(/^(?:export\s+)?DATABASE_URL\s*=\s*(.*)$/)
    if (!match) {
      continue
    }
    let value = match[1].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    } else {
      value = value.replace(/\s+#.*$/, '').trim()
    }
    return value
  }
  return undefined
}

export function readDatabaseUrl(repoRoot: string): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL
  }
  const envPath = join(repoRoot, 'backend', '.env')
  if (existsSync(envPath)) {
    const value = envDatabaseUrl(envPath)
    if (value) {
      return value
    }
  }
  return 'postgres://starter:starter@127.0.0.1:5432/starter'
}

export function sampleDatabaseUrl(baseUrl: string, suffix: string): string {
  const url = new URL(baseUrl)
  url.pathname = `/sample_product_${suffix}`
  return url.toString()
}

function databaseEnv(
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): NodeJS.ProcessEnv {
  return {
    ...env,
    DATABASE_URL: databaseUrl,
    SQLX_OFFLINE: 'false',
  }
}

export function createSampleDatabase(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): void {
  run(
    'cargo',
    ['sqlx', 'database', 'create'],
    backendDir,
    databaseEnv(env, databaseUrl),
  )
}

export function dropSampleDatabase(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): void {
  run(
    'cargo',
    ['sqlx', 'database', 'drop', '-y', '-f'],
    backendDir,
    databaseEnv(env, databaseUrl),
  )
}

export function migrateSampleDatabase(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): void {
  run(
    'cargo',
    ['sqlx', 'migrate', 'run'],
    backendDir,
    databaseEnv(env, databaseUrl),
  )
}

export function regenerateSampleCache(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): void {
  const prepareEnv = databaseEnv(env, databaseUrl)
  run(
    'cargo',
    ['sqlx', 'prepare', '--', '--all-features'],
    backendDir,
    prepareEnv,
  )
  run(
    'cargo',
    ['sqlx', 'prepare', '--check', '--', '--all-features'],
    backendDir,
    prepareEnv,
  )
}

export async function assertSqlxCacheHasNoNotes(
  root: string,
): Promise<void> {
  const cacheDir = join(root, 'backend', '.sqlx')
  for (const file of await readdir(cacheDir)) {
    const content = await readFile(join(cacheDir, file), 'utf8')
    if (/\bnotes\b/i.test(content)) {
      throw new Error(`sample product SQLx cache still contains ${file}`)
    }
  }
}

export function prepareSampleCache(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
  suffix: string,
): void {
  const targetUrl = sampleDatabaseUrl(databaseUrl, suffix)
  createSampleDatabase(backendDir, env, targetUrl)
  try {
    migrateSampleDatabase(backendDir, env, targetUrl)
    regenerateSampleCache(backendDir, env, targetUrl)
  } finally {
    dropSampleDatabase(backendDir, env, targetUrl)
  }
}
