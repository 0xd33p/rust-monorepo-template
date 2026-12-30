import { expect, test } from 'bun:test'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createProductionFinalizer } from './finalizer'

test('finalize runs the active cleanup before removing temp files and only once', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'production-finalizer-test-'))
  const registered: Array<() => Promise<void> | void> = []
  const order: string[] = []
  try {
    const finalizer = createProductionFinalizer(tempDir, (cleanup) => {
      registered.push(cleanup)
      return () => {
        const index = registered.indexOf(cleanup)
        if (index >= 0) {
          registered.splice(index, 1)
        }
      }
    })
    expect(registered).toHaveLength(1)
    finalizer.setActiveCleanup(async () => {
      order.push('cleanup')
    })
    await finalizer.finalize()
    await finalizer.finalize()
    expect(order).toEqual(['cleanup'])
    expect(await readdir(tempDir).catch(() => null)).toBeNull()
    finalizer.unregister()
    expect(registered).toHaveLength(0)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})

test('finalize still removes temp files and reports both errors when active cleanup fails', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'production-finalizer-test-'))
  try {
    const finalizer = createProductionFinalizer(tempDir, () => () => undefined)
    finalizer.setActiveCleanup(async () => {
      throw new Error('compose down failed')
    })
    await expect(finalizer.finalize()).rejects.toThrow(
      'compose down failed',
    )
    expect(await readdir(tempDir).catch(() => null)).toBeNull()
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})

test('takeActiveCleanup removes cleanup so finalize only removes temp files', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'production-finalizer-test-'))
  const order: string[] = []
  try {
    const finalizer = createProductionFinalizer(tempDir, () => () => undefined)
    finalizer.setActiveCleanup(async () => {
      order.push('cleanup')
    })
    const cleanup = finalizer.takeActiveCleanup()
    expect(cleanup).not.toBeNull()
    if (cleanup) {
      await cleanup()
    }
    await finalizer.finalize()
    expect(order).toEqual(['cleanup'])
    expect(await readdir(tempDir).catch(() => null)).toBeNull()
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})
