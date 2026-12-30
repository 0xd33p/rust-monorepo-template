import { createServer } from 'node:net'
import { expect, test } from 'bun:test'
import { assertPortsFree, isPortInUse, parseListenAddress } from './ports'

test('parseListenAddress reads host and port and rejects invalid values', () => {
  expect(parseListenAddress('127.0.0.1:3000')).toEqual({
    host: '127.0.0.1',
    port: 3000,
  })
  expect(parseListenAddress('[::1]:5173')).toEqual({ host: '::1', port: 5173 })
  expect(parseListenAddress('127.0.0.1')).toBeNull()
  expect(parseListenAddress('127.0.0.1:0')).toBeNull()
  expect(parseListenAddress('127.0.0.1:not-a-port')).toBeNull()
})

test('isPortInUse detects a listening socket and not a free port', async () => {
  const occupied = createServer()
  await new Promise<void>((resolve, reject) => {
    occupied.once('error', reject)
    occupied.listen(0, '127.0.0.1', () => resolve())
  })
  const occupiedAddress = occupied.address()
  if (!occupiedAddress || typeof occupiedAddress === 'string') {
    throw new Error('expected a TCP address')
  }

  const free = createServer()
  await new Promise<void>((resolve, reject) => {
    free.once('error', reject)
    free.listen(0, '127.0.0.1', () => resolve())
  })
  const freeAddress = free.address()
  if (!freeAddress || typeof freeAddress === 'string') {
    throw new Error('expected a TCP address')
  }
  await new Promise<void>((resolve) => free.close(() => resolve()))

  try {
    expect(await isPortInUse('127.0.0.1', occupiedAddress.port)).toBe(true)
    expect(await isPortInUse('127.0.0.1', freeAddress.port)).toBe(false)
  } finally {
    await new Promise<void>((resolve) => occupied.close(() => resolve()))
  }
})

test('assertPortsFree names the occupied port and skips nothing before it', async () => {
  const calls: Array<[string, number]> = []
  await expect(
    assertPortsFree(
      [
        { label: 'backend', host: '127.0.0.1', port: 3000 },
        { label: 'frontend', host: '127.0.0.1', port: 5173 },
      ],
      async (host, port) => {
        calls.push([host, port])
        return port === 5173
      },
    ),
  ).rejects.toThrow('frontend port 127.0.0.1:5173 is already in use')
  expect(calls).toEqual([
    ['127.0.0.1', 3000],
    ['127.0.0.1', 5173],
  ])
})

test('assertPortsFree resolves when both ports are free', async () => {
  await expect(
    assertPortsFree(
      [
        { label: 'backend', host: '127.0.0.1', port: 3000 },
        { label: 'frontend', host: '127.0.0.1', port: 5173 },
      ],
      async () => false,
    ),
  ).resolves.toBeUndefined()
})
