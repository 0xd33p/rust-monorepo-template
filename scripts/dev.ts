import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  backendCommand,
  frontendCommand,
  frontendHost,
  frontendPort,
  frontendUrl,
  type CommandSpec,
} from './command-specs'
import { startCompose } from './compose'
import { parseEnvValue } from './env'
import { errorMessage } from './errors'
import { assertPortsFree, parseListenAddress } from './ports'
import { probeCargoWatch } from './probes'
import {
  sleep,
  spawnManaged,
  stopProcesses,
  type ManagedProcess,
} from './process'
import { repoPaths, repoRoot } from './repo'
import { checkRequiredTools, printToolChecks } from './toolcheck'

const BACKEND_HEALTH_TIMEOUT_MS = 300_000
const FRONTEND_TIMEOUT_MS = 60_000
const SIGINT_EXIT_CODE = 130
const SIGTERM_EXIT_CODE = 143

function urlHost(host: string): string {
  return host.includes(':') ? `[${host}]` : host
}

async function waitForHttp(
  url: string,
  label: string,
  timeoutMs: number,
  isStopping: () => boolean,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'not attempted'
  while (Date.now() < deadline) {
    if (isStopping()) {
      throw new Error(`${label} startup interrupted`)
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1_000) })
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
    `${label} did not become ready at ${url} within ${timeoutMs}ms (${lastError})`,
  )
}

async function main(): Promise<number> {
  const paths = repoPaths(repoRoot)
  console.log('Checking required tools...')
  const required = checkRequiredTools(repoRoot)
  printToolChecks(required.checks)
  if (!required.ok) {
    console.error(
      'Required tools are missing. Install the tools above and rerun bun run dev.',
    )
    return 1
  }
  if (!existsSync(paths.envFile)) {
    console.error('backend/.env is missing. Run bun run setup first.')
    return 1
  }
  if (!existsSync(join(paths.frontendDir, 'node_modules'))) {
    console.error('Frontend dependencies are missing. Run bun run setup first.')
    return 1
  }

  const envContent = await readFile(paths.envFile, 'utf8')
  const listen = parseListenAddress(
    parseEnvValue(envContent, 'BIND_ADDR') ?? '',
  ) ?? { host: '127.0.0.1', port: 3000 }
  const healthHost = listen.host === '0.0.0.0' ? '127.0.0.1' : listen.host
  const healthUrl = `http://${urlHost(healthHost)}:${listen.port}/api/health`

  await assertPortsFree([
    { label: 'backend', host: listen.host, port: listen.port },
    { label: 'frontend', host: frontendHost, port: frontendPort },
  ])

  console.log('Starting PostgreSQL and Mailpit...')
  await startCompose(repoRoot)

  const cargoWatch = probeCargoWatch(repoRoot)
  if (!cargoWatch.available) {
    console.log(
      'cargo-watch not found; running cargo run without automatic reload. Install it with: cargo install cargo-watch --locked',
    )
  }

  const processes: ManagedProcess[] = []
  let finishing = false
  let resolveFinished: (code: number) => void = () => undefined
  const finished = new Promise<number>((resolve) => {
    resolveFinished = resolve
  })

  const finish = async (
    code: number,
    signal: NodeJS.Signals = 'SIGTERM',
    message?: string,
  ) => {
    if (finishing) {
      return
    }
    finishing = true
    if (message) {
      console.error(message)
    }
    await stopProcesses(processes, signal)
    resolveFinished(code)
  }

  process.on('SIGINT', () => {
    void finish(SIGINT_EXIT_CODE, 'SIGINT')
  })
  process.on('SIGTERM', () => {
    void finish(SIGTERM_EXIT_CODE, 'SIGTERM')
  })

  const start = (spec: CommandSpec): ManagedProcess => {
    const managed = spawnManaged(spec, {
      onExit: (exit) => {
        if (finishing) {
          return
        }
        const reason = exit.signal
          ? `signal ${exit.signal}`
          : `code ${exit.code ?? 1}`
        const code = exit.code && exit.code !== 0 ? exit.code : 1
        void finish(
          code,
          'SIGTERM',
          `[${exit.name}] exited with ${reason}; stopping the other dev processes.`,
        )
      },
    })
    processes.push(managed)
    return managed
  }

  start(backendCommand(repoRoot, cargoWatch.available))
  start(frontendCommand(repoRoot))

  const startup = (async () => {
    await waitForHttp(
      healthUrl,
      'backend health',
      BACKEND_HEALTH_TIMEOUT_MS,
      () => finishing,
    )
    await waitForHttp(
      frontendUrl,
      'frontend dev server',
      FRONTEND_TIMEOUT_MS,
      () => finishing,
    )
    console.log(`Backend ready at ${healthUrl}`)
    console.log(`Frontend ready at ${frontendUrl}`)
    console.log(
      'Press Ctrl+C to stop the backend and frontend; PostgreSQL and Mailpit stay running.',
    )
  })()

  try {
    return await Promise.race([
      finished,
      startup
        .then(() => new Promise<number>(() => undefined))
        .catch((error) => {
          if (finishing) {
            return finished
          }
          void finish(1, 'SIGTERM', errorMessage(error))
          return finished
        }),
    ])
  } finally {
    await stopProcesses(processes, 'SIGTERM')
  }
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
