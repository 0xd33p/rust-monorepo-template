import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  acceptanceDatabaseName,
  backendUrl,
  baseUrl,
  databaseUrl,
  logsDir,
  mailpitUrl,
  repoRoot,
} from './config'
import { clearMailpit } from './mailpit'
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
  start: (signal: AbortSignal) => Promise<void>
  stop: () => Promise<void>
}

const HEALTH_TIMEOUT_MS = 180_000
const FRONTEND_TIMEOUT_MS = 60_000

export function createStack(): RunningStack {
  const processes: LoggedProcess[] = []
  let stopping: Promise<void> | undefined
  let postgresWasRunning = true
  let postgresTouched = false
  let mailpitWasRunning = true
  let mailpitTouched = false

  const stop = () => {
    stopping ??= (async () => {
      await stopProcesses(processes)
      if (postgresTouched && !postgresWasRunning) {
        await stopService('postgres')
      }
      if (mailpitTouched && !mailpitWasRunning) {
        await stopService('mailpit')
      }
    })()
    return stopping
  }

  const start = async (signal: AbortSignal) => {
    await mkdir(logsDir, { recursive: true })
    assertNotAborted(signal)
    await assertPortsFree()
    assertNotAborted(signal)
    postgresWasRunning = await isServiceRunning('postgres', signal)
    mailpitWasRunning = await isServiceRunning('mailpit', signal)
    assertNotAborted(signal)
    postgresTouched = true
    mailpitTouched = true
    await runChecked(
      'docker',
      ['compose', 'up', '-d', '--wait', 'postgres', 'mailpit'],
      signal,
    )
    assertNotStopping(signal, stopping)
    await waitForMailpit(signal)
    await clearMailpit()
    await runChecked(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        'starter',
        '-d',
        'postgres',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `drop database if exists ${acceptanceDatabaseName} with (force)`,
        '-c',
        `create database ${acceptanceDatabaseName}`,
      ],
      signal,
    )
    assertNotStopping(signal, stopping)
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
        PASSWORD_RESET_TTL_SECS: '1800',
        PASSWORD_RESET_COOLDOWN_SECS: '60',
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: '1025',
        SMTP_TLS: 'none',
        SMTP_FROM: 'no-reply@example.com',
        SQLX_OFFLINE: 'true',
      },
    )
    processes.push(backend)
    await waitForHttp(
      `${backendUrl}/api/health`,
      'backend health',
      backend,
      HEALTH_TIMEOUT_MS,
      signal,
    )
    await waitForHttp(
      `${backendUrl}/api/ready`,
      'backend readiness',
      backend,
      HEALTH_TIMEOUT_MS,
      signal,
    )
    assertNotStopping(signal, stopping)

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
    await waitForHttp(baseUrl, 'frontend', frontend, FRONTEND_TIMEOUT_MS, signal)
    await waitForHttp(
      `${baseUrl}/api/health`,
      'frontend /api proxy',
      frontend,
      15_000,
      signal,
    )
  }

  return { start, stop }
}

function assertNotStopping(
  signal: AbortSignal,
  stopping: Promise<void> | undefined,
): void {
  assertNotAborted(signal)
  if (stopping) {
    throw new Error('acceptance interrupted')
  }
}

function assertNotAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('acceptance interrupted')
  }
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

async function isServiceRunning(
  service: string,
  signal: AbortSignal,
): Promise<boolean> {
  const output = await runChecked(
    'docker',
    ['compose', 'ps', service, '--status', 'running', '-q'],
    signal,
  )
  return output.trim().length > 0
}

async function stopService(service: string): Promise<void> {
  try {
    await runChecked('docker', ['compose', 'stop', service])
  } catch (error) {
    console.error(`WARN could not stop ${service}: ${errorMessage(error)}`)
  }
}

async function waitForMailpit(signal: AbortSignal): Promise<void> {
  const deadline = Date.now() + 30_000
  let lastError = 'not attempted'
  while (Date.now() < deadline) {
    assertNotAborted(signal)
    try {
      const response = await fetch(`${mailpitUrl}/api/v1/messages`, {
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
    `Mailpit did not become ready at ${mailpitUrl} within 30000ms (${lastError})`,
  )
}

async function waitForHttp(
  url: string,
  label: string,
  process: LoggedProcess,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'not attempted'
  while (Date.now() < deadline) {
    assertNotAborted(signal)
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
