import { spawn, type ChildProcess } from 'node:child_process'
import { errorMessage } from '../errors'
import { isPortInUse } from '../ports'
import { sleep } from '../process'
import {
  backendHost,
  backendPort,
} from './ports'
import { frontendHost, frontendPort } from '../command-specs'
import type { DevSession, OnboardingWorkspace } from './types'

const defaultTimeoutMs = 600_000
const defaultPollMs = 250
const stopGraceMs = 15_000
const portReleaseTimeoutMs = 5_000

export interface UrlTarget {
  url: string
  label: string
}

export interface WaitForUrlsOptions {
  targets: UrlTarget[]
  timeoutMs: number
  now: () => number
  sleep: (ms: number) => Promise<void>
  fetchImpl?: typeof fetch
  pollMs?: number
  checkFailed?: () => void
}

export async function waitForUrlsReady(
  options: WaitForUrlsOptions,
): Promise<void> {
  const fetchImpl = options.fetchImpl ?? fetch
  const pending = new Map(options.targets.map((target) => [target.url, target]))
  const lastErrors = new Map<string, string>()
  const deadline = options.now() + options.timeoutMs
  while (pending.size > 0) {
    options.checkFailed?.()
    if (options.now() >= deadline) {
      const detail = [...pending.values()]
        .map(
          (target) =>
            `${target.label} (${lastErrors.get(target.url) ?? 'not attempted'})`,
        )
        .join(', ')
      throw new Error(
        `${detail} did not become ready within ${options.timeoutMs}ms`,
      )
    }
    for (const [url, target] of [...pending]) {
      try {
        const response = await fetchImpl(url, {
          signal: AbortSignal.timeout(1_000),
        })
        await response.body?.cancel().catch(() => undefined)
        if (response.ok) {
          pending.delete(url)
        } else {
          lastErrors.set(url, `HTTP ${response.status}`)
        }
      } catch (error) {
        lastErrors.set(url, errorMessage(error))
      }
    }
    if (pending.size > 0) {
      options.checkFailed?.()
      await options.sleep(options.pollMs ?? defaultPollMs)
    }
  }
}

function groupSignal(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal)
  } catch {
    void 0
  }
}

async function waitUntilExited(
  exited: Promise<void>,
  timeoutMs: number,
): Promise<boolean> {
  return Promise.race([
    exited.then(() => true),
    sleep(timeoutMs).then(() => false),
  ])
}

async function waitForPortsFree(
  timeoutMs: number,
  checkPort: (host: string, port: number) => Promise<boolean>,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const occupied = await Promise.all([
      checkPort(backendHost, backendPort),
      checkPort(frontendHost, frontendPort),
    ])
    if (!occupied.some(Boolean)) {
      return true
    }
    await sleep(100)
  }
  return false
}

export interface StartDevOptions {
  timeoutMs?: number
  now?: () => number
  fetchImpl?: typeof fetch
  pollMs?: number
  sleep?: (ms: number) => Promise<void>
  checkPort?: (host: string, port: number) => Promise<boolean>
  registerCleanup?: (
    cleanup: () => Promise<void> | void,
  ) => () => void
  log?: (line: string) => void
}

export async function startDevAndWaitReady(
  workspace: OnboardingWorkspace,
  options: StartDevOptions = {},
): Promise<DevSession> {
  const child: ChildProcess = spawn('bun', ['run', 'dev'], {
    cwd: workspace.root,
    env: workspace.env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let logs = ''
  const append = (chunk: Buffer) => {
    logs = `${logs}${chunk.toString()}`.slice(-40_000)
  }
  child.stdout?.on('data', append)
  child.stderr?.on('data', append)

  let exitedEarly = false
  let exitReason = ''
  let spawnError: Error | undefined
  const exited = new Promise<void>((resolveExit) => {
    child.once('exit', (code, signal) => {
      exitedEarly = true
      exitReason = signal ? `signal ${signal}` : `code ${code ?? 1}`
      resolveExit()
    })
    child.once('error', (error) => {
      spawnError = error
      exitedEarly = true
      exitReason = error.message
      resolveExit()
    })
  })

  let stopping: Promise<void> | null = null
  const stop = (): Promise<void> => {
    if (stopping) {
      return stopping
    }
    stopping = (async () => {
      const pid = child.pid
      if (pid && child.exitCode === null && child.signalCode === null) {
        groupSignal(pid, 'SIGTERM')
        if (!(await waitUntilExited(exited, stopGraceMs))) {
          groupSignal(pid, 'SIGKILL')
          await waitUntilExited(exited, 2_000)
        }
      }
      const checkPort = options.checkPort ?? isPortInUse
      const released = await waitForPortsFree(
        portReleaseTimeoutMs,
        checkPort,
      )
      if (!released) {
        throw new Error(
          'Dev processes left ports 3000 or 5173 in use after stopping.',
        )
      }
    })()
    return stopping
  }
  const unregister = options.registerCleanup?.(stop) ?? (() => undefined)
  const stopAndUnregister = async () => {
    unregister()
    await stop()
  }

  try {
    await waitForUrlsReady({
      targets: [
        { url: workspace.healthUrl, label: 'backend health' },
        { url: workspace.frontendUrl, label: 'frontend dev server' },
      ],
      timeoutMs: options.timeoutMs ?? defaultTimeoutMs,
      pollMs: options.pollMs,
      now: options.now ?? (() => Date.now()),
      sleep: options.sleep ?? sleep,
      fetchImpl: options.fetchImpl,
      checkFailed: () => {
        if (spawnError) {
          throw new Error(`bun run dev could not start: ${spawnError.message}`)
        }
        if (
          exitedEarly ||
          child.exitCode !== null ||
          child.signalCode !== null
        ) {
          const reason =
            exitReason ||
            `code ${child.exitCode ?? ''}${child.signalCode ?? ''}`
          throw new Error(
            `bun run dev exited with ${reason} before becoming ready\n${logs}`,
          )
        }
      },
    })
  } catch (error) {
    await stop().catch(() => undefined)
    unregister()
    throw error
  }

  return { stop: stopAndUnregister }
}
