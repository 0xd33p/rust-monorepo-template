import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, type WriteStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { errorMessage } from './assertions'
import { logsDir, repoRoot } from './config'

export interface LoggedProcess {
  name: string
  child: ChildProcess
  logPath: string
  stream: WriteStream
}

export function spawnLogged(
  name: string,
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): LoggedProcess {
  const logPath = join(logsDir, `${name}.log`)
  const stream = createWriteStream(logPath, { flags: 'w' })
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout?.pipe(stream)
  child.stderr?.pipe(stream)
  child.on('error', (error) => {
    stream.write(`\nspawn error: ${error.message}\n`)
  })
  return { name, child, logPath, stream }
}

export async function stopProcesses(processed: LoggedProcess[]): Promise<void> {
  await Promise.all(processed.reverse().map((entry) => stopProcess(entry)))
}

async function stopProcess(entry: LoggedProcess): Promise<void> {
  const { child } = entry
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
    const deadline = Date.now() + 5_000
    while (
      child.exitCode === null &&
      child.signalCode === null &&
      Date.now() < deadline
    ) {
      await sleep(100)
    }
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }
  }
  await new Promise<void>((resolve) => {
    if (entry.stream.writableEnded) {
      resolve()
      return
    }
    entry.stream.end(resolve)
  })
}

export function runChecked(
  command: string,
  args: string[],
  signal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('acceptance interrupted'))
      return
    }
    const child = spawn(command, args, {
      cwd: repoRoot,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const abort = () => {
      if (settled) {
        return
      }
      settled = true
      child.kill('SIGTERM')
      reject(new Error('acceptance interrupted'))
    }
    signal?.addEventListener('abort', abort, { once: true })
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', (error) => {
      if (settled) {
        return
      }
      settled = true
      signal?.removeEventListener('abort', abort)
      reject(error)
    })
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort)
      if (settled) {
        return
      }
      settled = true
      if (code === 0) {
        resolve(stdout)
        return
      }
      reject(
        new Error(
          `${command} ${args.join(' ')} failed with code ${code}.\n${stderr.trim() || stdout.trim()}`,
        ),
      )
    })
  })
}

export async function logTail(logPath: string): Promise<string> {
  if (!existsSync(logPath)) {
    return 'No log output was captured.'
  }
  const content = await readFile(logPath, 'utf8')
  const lines = content.trimEnd().split('\n')
  return `Last log lines:\n${lines.slice(-30).join('\n')}`
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export { errorMessage }
