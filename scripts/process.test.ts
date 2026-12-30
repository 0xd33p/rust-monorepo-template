import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { createLinePrefixer, sleep, stopProcesses } from './process'

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

test('line prefixer prefixes complete lines across chunks and flushes the last line', () => {
  const lines: string[] = []
  const prefixer = createLinePrefixer('[backend] ', (line) => lines.push(line))
  prefixer.push('first line\nsec')
  prefixer.push('ond line\r\nthird')
  prefixer.flush()
  expect(lines).toEqual([
    '[backend] first line\n',
    '[backend] second line\n',
    '[backend] third\n',
  ])
})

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
    let alive = true
    for (let attempt = 0; attempt < 100; attempt += 1) {
      alive = isAlive(nestedPid!)
      if (!alive) {
        break
      }
      await sleep(20)
    }
    expect(alive).toBe(false)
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
