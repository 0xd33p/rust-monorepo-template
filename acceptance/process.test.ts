import { spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { stopProcesses, type LoggedProcess } from './process'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test('stopProcesses terminates the detached process group and its children', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'acceptance-process-'))
  const pidFile = join(dir, 'child.pid')
  const logPath = join(dir, 'child.log')
  const stream = createWriteStream(logPath)
  const child = spawn(
    'sh',
    ['-c', `sleep 60 & echo $! > "${pidFile}"; wait`],
    { detached: true, stdio: 'ignore' },
  )

  let childPid: number | undefined
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const text = await readFile(pidFile, 'utf8').catch(() => '')
    if (text.trim()) {
      childPid = Number(text.trim())
      break
    }
    await sleep(20)
  }
  expect(childPid).toBeDefined()

  const entry: LoggedProcess = { name: 'test', child, logPath, stream }
  try {
    await stopProcesses([entry])
    let alive = true
    for (let attempt = 0; attempt < 50; attempt += 1) {
      alive = isAlive(childPid!)
      if (!alive) {
        break
      }
      await sleep(20)
    }
    expect(alive).toBe(false)
  } finally {
    if (childPid && isAlive(childPid)) {
      try {
        process.kill(childPid, 'SIGKILL')
      } catch {
        void 0
      }
    }
    try {
      process.kill(-child.pid!, 'SIGKILL')
    } catch {
      void 0
    }
    await rm(dir, { recursive: true, force: true })
  }
})
