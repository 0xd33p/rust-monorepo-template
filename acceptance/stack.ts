import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  backendUrl,
  baseUrl,
  databaseUrl,
  logsDir,
  repoRoot,
} from './config'
import {
  errorMessage,
  logTail,
  runChecked,
  sleep,
  spawnLogged,
  stopProcesses,
  type LoggedProcess,
} from './process'

export interface RunningStack {
  stop: () => Promise<void>
}

const HEALTH_TIMEOUT_MS = 180_000
const FRONTEND_TIMEOUT_MS = 60_000

export async function startStack(): Promise<RunningStack> {
  await mkdir(logsDir, { recursive: true })
  await assertPortsFree()
  const postgresWasRunning = await isPostgresRunning()
  await runChecked('docker', ['compose', 'up', '-d', '--wait', 'postgres'])
  const processes: LoggedProcess[] = []
  let stopping: Promise<void> | undefined

  const stop = () => {
    stopping ??= (async () => {
      await stopProcesses(processes)
      if (!postgresWasRunning) {
        await stopPostgres()
      }
    })()
    return stopping
  }

  try {
    console.log('Starting backend on 127.0.0.1:3000...')
    const backend = spawnLogged(
      'backend',
      'cargo',
      ['run'],
      join(repoRoot, 'backend'),
      {
        ...process.env,
        BIND_ADDR: '127.0.0.1:3000',
        DATABASE_URL: databaseUrl,
        APP_ORIGIN: baseUrl,
        COOKIE_SECURE: 'false',
        LOG_FILTER: 'info',
        SESSION_IDLE_TIMEOUT_SECS: '604800',
        SESSION_ABSOLUTE_TIMEOUT_SECS: '2592000',
        AUTH_IP_MAX_REQUESTS: '1000',
        AUTH_IP_WINDOW_SECS: '60',
        LOGIN_MAX_FAILURES: '5',
        LOGIN_LOCKOUT_SECS: '900',
        SQLX_OFFLINE: 'true',
      },
    )
    processes.push(backend)
    await waitForHttp(`${backendUrl}/api/health`, 'backend health', backend, HEALTH_TIMEOUT_MS)
    await waitForHttp(`${backendUrl}/api/ready`, 'backend readiness', backend, HEALTH_TIMEOUT_MS)

    if (!existsSync(join(repoRoot, 'frontend', 'node_modules'))) {
      throw new Error(
        'frontend dependencies are missing. Run `cd frontend && bun install` before acceptance.',
      )
    }

    console.log('Starting frontend on 127.0.0.1:5173...')
    const frontend = spawnLogged(
      'frontend',
      'bun',
      ['run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
      join(repoRoot, 'frontend'),
      process.env,
    )
    processes.push(frontend)
    await waitForHttp(baseUrl, 'frontend', frontend, FRONTEND_TIMEOUT_MS)
    await waitForHttp(`${baseUrl}/api/health`, 'frontend /api proxy', frontend, 15_000)
  } catch (error) {
    await stop()
    throw error
  }

  return { stop }
}

async function assertPortsFree(): Promise<void> {
  for (const [label, url] of [
    ['backend', `${backendUrl}/api/health`],
    ['frontend', baseUrl],
  ] as const) {
    if (await isReachable(url)) {
      throw new Error(
        `${label} already responds at ${url}. Stop the existing dev server before running acceptance.`,
      )
    }
  }
}

async function isReachable(url: string): Promise<boolean> {
  try {
    await fetch(url, { signal: AbortSignal.timeout(500) })
    return true
  } catch {
    return false
  }
}

async function isPostgresRunning(): Promise<boolean> {
  const output = await runChecked('docker', [
    'compose',
    'ps',
    'postgres',
    '--status',
    'running',
    '-q',
  ])
  return output.trim().length > 0
}

async function stopPostgres(): Promise<void> {
  try {
    await runChecked('docker', ['compose', 'stop', 'postgres'])
  } catch (error) {
    console.error(`WARN could not stop PostgreSQL: ${errorMessage(error)}`)
  }
}

async function waitForHttp(
  url: string,
  label: string,
  process: LoggedProcess,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'not attempted'
  while (Date.now() < deadline) {
    if (process.child.exitCode !== null) {
      throw new Error(
        `${label} process exited with code ${process.child.exitCode}.\n${await logTail(process.logPath)}`,
      )
    }
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(1_000),
      })
      await response.body?.cancel().catch(() => undefined)
      if (response.ok) {
        return
      }
      lastError = `HTTP ${response.status}`
    } catch (error) {
      lastError = errorMessage(error)
    }
    await sleep(250)
  }
  throw new Error(
    `${label} did not become ready at ${url} within ${timeoutMs}ms (${lastError}).\n${await logTail(process.logPath)}`,
  )
}
