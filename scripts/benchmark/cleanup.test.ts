import { expect, test } from 'bun:test'
import { createCleanupRegistry } from './cleanup'

test('runAll runs registered cleanups in reverse order and only once', async () => {
  const registry = createCleanupRegistry()
  const calls: string[] = []
  registry.register(() => {
    calls.push('first')
  })
  registry.register(async () => {
    await Promise.resolve()
    calls.push('second')
  })
  await registry.runAll()
  await registry.runAll()
  expect(calls).toEqual(['second', 'first'])
})

test('an unregistered cleanup does not run', async () => {
  const registry = createCleanupRegistry()
  const calls: string[] = []
  const unregister = registry.register(() => {
    calls.push('removed')
  })
  registry.register(() => {
    calls.push('kept')
  })
  unregister()
  await registry.runAll()
  expect(calls).toEqual(['kept'])
})

test('a failing cleanup is reported and does not stop later cleanups', async () => {
  const errors: unknown[] = []
  const registry = createCleanupRegistry((error) => errors.push(error))
  const calls: string[] = []
  registry.register(() => {
    calls.push('first')
  })
  registry.register(() => {
    calls.push('failing')
    throw new Error('boom')
  })
  registry.register(() => {
    calls.push('last')
  })
  await registry.runAll()
  expect(calls).toEqual(['last', 'failing', 'first'])
  expect(errors).toHaveLength(1)
  expect(errors[0]).toBeInstanceOf(Error)
  if (errors[0] instanceof Error) {
    expect(errors[0].message).toBe('boom')
  }
})
