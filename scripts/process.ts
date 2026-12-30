import { spawn, type ChildProcess } from 'node:child_process'
import type { CommandSpec } from './command-specs'

export interface ProcessExit {
  name: string
  code: number | null
  signal: NodeJS.Signals | null
}

export interface ManagedProcess {
  name: string
  child: ChildProcess
  done: Promise<ProcessExit>
}

export interface StoppableProcess {
  name: string
  child: ChildProcess
}

interface LinePrefixer {
  push(chunk: string): void
  flush(): void
}

function createLinePrefixer(
  prefix: string,
  write: (line: string) => void,
): LinePrefixer {
  let pending = ''
  const emit = (line: string) =>
    write(`${prefix}${line.replace(/\r$/, '')}\n`)
  return {
    push(chunk) {
      pending += chunk
      const lines = pending.split('\n')
      pending = lines.pop() ?? ''
      for (const line of lines) {
        emit(line)
      }
    },
    flush() {
      if (pending.length > 0) {
        emit(pending)
        pending = ''
      }
    },
  }
}

export function spawnManaged(
  spec: CommandSpec,
  options: {
    env?: NodeJS.ProcessEnv
    onExit?: (exit: ProcessExit) => void
  } = {},
): ManagedProcess {
  const child = spawn(spec.command, spec.args, {
    cwd: spec.cwd,
    env: options.env ?? process.env,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const prefix = `[${spec.name}] `
  const stdout = createLinePrefixer(prefix, (line) => process.stdout.write(line))
  const stderr = createLinePrefixer(prefix, (line) => process.stderr.write(line))
  child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk.toString()))
  child.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk.toString()))
  let resolveDone: (exit: ProcessExit) => void = () => undefined
  const done = new Promise<ProcessExit>((resolve) => {
    resolveDone = resolve
  })
  let settled = false
  const settle = (exit: ProcessExit) => {
    if (settled) {
      return
    }
    settled = true
    stdout.flush()
    stderr.flush()
    resolveDone(exit)
    options.onExit?.(exit)
  }
  child.once('error', (error) => {
    stderr.push(`${error.message}\n`)
    settle({ name: spec.name, code: 127, signal: null })
  })
  child.once('close', (code, signal) => {
    settle({ name: spec.name, code, signal })
  })
  return { name: spec.name, child, done }
}

export async function stopProcesses(
  entries: StoppableProcess[],
  signal: NodeJS.Signals = 'SIGTERM',
  graceMs = 5_000,
): Promise<void> {
  for (const entry of [...entries].reverse()) {
    await stopProcess(entry, signal, graceMs)
  }
}

function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0)
    return true
  } catch {
    return false
  }
}

function childRunning(child: ChildProcess): boolean {
  return child.exitCode === null && child.signalCode === null
}

function stillRunning(child: ChildProcess, pid: number): boolean {
  return childRunning(child) || groupAlive(pid)
}

async function waitUntilGone(
  child: ChildProcess,
  pid: number,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (!stillRunning(child, pid)) {
      return true
    }
    await sleep(25)
  }
  return !stillRunning(child, pid)
}

async function stopProcess(
  entry: StoppableProcess,
  signal: NodeJS.Signals,
  graceMs: number,
): Promise<void> {
  const { child } = entry
  if (!child.pid) {
    return
  }
  const pid = child.pid
  signalProcess(child, pid, signal)
  if (await waitUntilGone(child, pid, graceMs)) {
    return
  }
  signalProcess(child, pid, 'SIGKILL')
  await waitUntilGone(child, pid, 1_000)
}

function signalProcess(
  child: ChildProcess,
  pid: number,
  signal: NodeJS.Signals,
): void {
  try {
    process.kill(-pid, signal)
  } catch {
    try {
      child.kill(signal)
    } catch {
      void 0
    }
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
