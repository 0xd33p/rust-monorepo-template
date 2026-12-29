import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { isAbsolute, join, resolve } from 'node:path'
import { run } from './command'

const startTimeoutMs = 60_000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((error) => (error ? reject(error) : resolvePort(port)))
    })
  })
}

function backendBinaryPath(
  backendDir: string,
  env: NodeJS.ProcessEnv,
): string {
  const configured = env.CARGO_TARGET_DIR ?? join(backendDir, 'target')
  const targetDir = isAbsolute(configured)
    ? configured
    : resolve(backendDir, configured)
  return join(targetDir, 'debug', 'app-backend')
}

export function buildBackend(
  backendDir: string,
  env: NodeJS.ProcessEnv,
): string {
  run(
    'cargo',
    ['build', '--bin', 'app-backend', '--all-features'],
    backendDir,
    env,
  )
  return backendBinaryPath(backendDir, env)
}

export interface RunningBackend {
  stop: () => Promise<void>
}

async function stopChild(child: ChildProcess, exited: Promise<void>) {
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
    await Promise.race([exited, sleep(5_000)])
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }
  }
  await exited
}

export async function startBackend(
  binaryPath: string,
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): Promise<RunningBackend> {
  const port = await freePort()
  const child = spawn(binaryPath, [], {
    cwd: backendDir,
    env: {
      ...env,
      BIND_ADDR: `127.0.0.1:${port}`,
      DATABASE_URL: databaseUrl,
      APP_ORIGIN: 'http://localhost:5173',
      COOKIE_SECURE: 'false',
      LOG_FILTER: 'info',
      SQLX_OFFLINE: 'true',
    },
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
  let spawnError: Error | undefined
  const exited = new Promise<void>((resolveExit) => {
    child.once('exit', () => {
      exitedEarly = true
      resolveExit()
    })
    child.once('error', (error) => {
      spawnError = error
      exitedEarly = true
      resolveExit()
    })
  })
  const stop = () => stopChild(child, exited)

  try {
    const deadline = Date.now() + startTimeoutMs
    for (const path of ['/api/health', '/api/ready']) {
      while (Date.now() < deadline) {
        if (spawnError) {
          throw new Error(
            `upgraded backend failed to start: ${spawnError.message}\n${logs}`,
          )
        }
        if (
          exitedEarly ||
          child.exitCode !== null ||
          child.signalCode !== null
        ) {
          throw new Error(
            `upgraded backend exited with ${child.exitCode ?? child.signalCode} before ${path} responded\n${logs}`,
          )
        }
        try {
          const response = await fetch(`http://127.0.0.1:${port}${path}`, {
            signal: AbortSignal.timeout(1_000),
          })
          if (response.status === 200) {
            break
          }
        } catch {
          void 0
        }
        await sleep(100)
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `upgraded backend did not return 200 from ${path}\n${logs}`,
        )
      }
    }
  } catch (error) {
    await stop()
    throw error
  }
  return { stop }
}
