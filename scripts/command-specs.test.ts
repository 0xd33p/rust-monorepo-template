import { expect, test } from 'bun:test'
import {
  backendCommand,
  composeUpCommand,
  frontendCommand,
  installCommands,
} from './command-specs'

test('compose command waits for postgres and mailpit health', () => {
  const spec = composeUpCommand('/tmp/example')
  expect(spec.command).toBe('docker')
  expect(spec.args).toEqual([
    'compose',
    'up',
    '-d',
    '--wait',
    'postgres',
    'mailpit',
  ])
  expect(spec.cwd).toBe('/tmp/example')
})

test('setup installs root and frontend dependencies with the frozen lockfile', () => {
  const specs = installCommands('/tmp/example')
  expect(
    specs.map((spec) => [spec.name, spec.command, spec.args, spec.cwd]),
  ).toEqual([
    [
      'root dependencies',
      'bun',
      ['install', '--frozen-lockfile'],
      '/tmp/example',
    ],
    [
      'frontend dependencies',
      'bun',
      ['install', '--frozen-lockfile'],
      '/tmp/example/frontend',
    ],
  ])
})

test('backend uses cargo watch when available and cargo run as the fallback', () => {
  const watch = backendCommand('/tmp/example', true)
  expect(watch.command).toBe('cargo')
  expect(watch.args).toEqual(['watch', '-x', 'run'])
  expect(watch.cwd).toBe('/tmp/example/backend')

  const fallback = backendCommand('/tmp/example', false)
  expect(fallback.command).toBe('cargo')
  expect(fallback.args).toEqual(['run'])
  expect(fallback.cwd).toBe('/tmp/example/backend')
})

test('frontend pins loopback host and port with a strict port check', () => {
  const spec = frontendCommand('/tmp/example')
  expect(spec.command).toBe('bun')
  expect(spec.args).toEqual([
    'run',
    'dev',
    '--',
    '--host',
    '127.0.0.1',
    '--port',
    '5173',
    '--strictPort',
  ])
  expect(spec.cwd).toBe('/tmp/example/frontend')
})
