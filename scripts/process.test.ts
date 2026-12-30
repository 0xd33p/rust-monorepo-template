import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { sleep, stopProcesses } from './process'

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function waitForDead(pid: number): Promise<boolean> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (!isAlive(pid)) {
      return true
    }
    await sleep(20)
  }
  return !isAlive(pid)
}

test('stopProcesses terminates the process group and its children', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scripts-process-'))
  const pidFile = join(dir, 'child.pid')
  const child = spawn(
    'sh',
    ['-c', `sleep 60 & echo $! > "${pidFile}"; wait`],
    { detached: true, stdio: 'ignore' },
  )
  try {
    let nestedPid: number | undefined
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const text = await readFile(pidFile, 'utf8').catch(() => '')
      if (text.trim()) {
        nestedPid = Number(text.trim())
        break
      }
      await sleep(20)
    }
    expect(nestedPid).toBeDefined()

    await stopProcesses([{ name: 'test', child }])
    expect(await waitForDead(nestedPid!)).toBe(true)
    expect(child.exitCode !== null || child.signalCode !== null).toBe(true)
  } finally {
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        void 0
      }
    }
    await rm(dir, { recursive: true, force: true })
  }
})

test('stopProcesses kills surviving descendants after the managed parent exits', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'scripts-process-'))
  const pidFile = join(dir, 'descendant.pid')
  const child = spawn(
    'sh',
    [
      '-c',
      `(trap "" TERM; exec sleep 60) & echo $! > "${pidFile}"; exit 0`,
    ],
    { detached: true, stdio: 'ignore' },
  )
  try {
    let descendantPid: number | undefined
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const text = await readFile(pidFile, 'utf8').catch(() => '')
      if (text.trim()) {
        descendantPid = Number(text.trim())
        break
      }
      await sleep(20)
    }
    expect(descendantPid).toBeDefined()
    await new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) {
        resolve()
        return
      }
      child.once('exit', () => resolve())
    })
    expect(isAlive(descendantPid!)).toBe(true)

    await stopProcesses([{ name: 'test', child }], 'SIGTERM', 100)
    expect(await waitForDead(descendantPid!)).toBe(true)
  } finally {
    if (child.pid) {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        void 0
      }
    }
    await rm(dir, { recursive: true, force: true })
  }
})
