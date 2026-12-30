import { spawn, type ChildProcess } from 'node:child_process'
import type { CommandSpec } from './commands'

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

export interface LinePrefixer {
  push(chunk: string): void
  flush(): void
}

export function createLinePrefixer(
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

async function stopProcess(
  entry: StoppableProcess,
  signal: NodeJS.Signals,
  graceMs: number,
): Promise<void> {
  const { child } = entry
  if (!child.pid) {
    return
  }
  const running = child.exitCode === null && child.signalCode === null
  if (!running) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      void 0
    }
    return
  }
  signalGroup(child, signal)
  const deadline = Date.now() + graceMs
  while (
    child.exitCode === null &&
    child.signalCode === null &&
    Date.now() < deadline
  ) {
    await sleep(50)
  }
  if (child.exitCode === null && child.signalCode === null) {
    signalGroup(child, 'SIGKILL')
  }
}

function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) {
    return
  }
  try {
    process.kill(-child.pid, signal)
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
