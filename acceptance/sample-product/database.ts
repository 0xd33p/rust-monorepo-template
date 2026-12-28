import { existsSync, readFileSync } from 'node:fs'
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

function sampleDatabaseUrl(baseUrl: string, suffix: string): string {
  const url = new URL(baseUrl)
  url.pathname = `/sample_product_${suffix}`
  return url.toString()
}

export function prepareSampleCache(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
  suffix: string,
): void {
  const prepareEnv = {
    ...env,
    DATABASE_URL: sampleDatabaseUrl(databaseUrl, suffix),
    SQLX_OFFLINE: 'false',
  }
  run('cargo', ['sqlx', 'database', 'create'], backendDir, prepareEnv)
  try {
    run('cargo', ['sqlx', 'migrate', 'run'], backendDir, prepareEnv)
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
  } finally {
    run(
      'cargo',
      ['sqlx', 'database', 'drop', '-y', '-f'],
      backendDir,
      prepareEnv,
    )
  }
}
