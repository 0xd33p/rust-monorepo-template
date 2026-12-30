import { expect, test } from 'bun:test'
import { commandLine } from '../command-specs'
import { checkSteps, parseCheckMode } from './specs'

const root = '/tmp/example'
const env = { PATH: '/usr/bin', SQLX_OFFLINE: 'true' }

test('parseCheckMode accepts only the documented modes', () => {
  expect(parseCheckMode('fast')).toBe('fast')
  expect(parseCheckMode('full')).toBe('full')
  expect(() => parseCheckMode('quick')).toThrow('Unknown check mode "quick"')
  expect(() => parseCheckMode(undefined)).toThrow(
    'Run bun run check:fast or bun run check.',
  )
})

test('fast check runs formatting, product tests, and frontend checks in order', () => {
  const steps = checkSteps('fast', root, env)
  expect(steps).toEqual([
    {
      kind: 'command',
      name: 'backend format',
      spec: {
        name: 'backend format',
        command: 'cargo',
        args: ['fmt', '--all', '--', '--check'],
        cwd: '/tmp/example/backend',
        env,
      },
    },
    {
      kind: 'command',
      name: 'backend product tests',
      spec: {
        name: 'backend product tests',
        command: 'cargo',
        args: ['test', '--all-features', '--test', 'product'],
        cwd: '/tmp/example/backend',
        env,
      },
    },
    {
      kind: 'command',
      name: 'frontend lint',
      spec: {
        name: 'frontend lint',
        command: 'bun',
        args: ['run', 'lint'],
        cwd: '/tmp/example/frontend',
        env,
      },
    },
    {
      kind: 'command',
      name: 'frontend typecheck',
      spec: {
        name: 'frontend typecheck',
        command: 'bun',
        args: ['run', 'typecheck'],
        cwd: '/tmp/example/frontend',
        env,
      },
    },
    {
      kind: 'command',
      name: 'frontend unit tests',
      spec: {
        name: 'frontend unit tests',
        command: 'bun',
        args: ['run', 'test'],
        cwd: '/tmp/example/frontend',
        env,
      },
    },
  ])
})

test('full check mirrors CI including clippy, all tests, sqlx check, build, and root tests', () => {
  const steps = checkSteps('full', root, env)
  const summary = steps.map((step) =>
    step.kind === 'sqlx-check' ? step.name : `${step.name}: ${commandLine(step.spec)}`,
  )
  expect(summary).toEqual([
    'backend format: cargo fmt --all -- --check',
    'backend clippy: cargo clippy --all-targets --all-features -- -D warnings',
    'backend tests: cargo test --all-features',
    'sqlx prepare check',
    'frontend lint: bun run lint',
    'frontend typecheck: bun run typecheck',
    'frontend unit tests: bun run test',
    'frontend build: bun run build',
    'root tests: bun run test',
  ])
  for (const step of steps) {
    if (step.kind === 'command') {
      expect(step.spec.env).toBe(env)
    }
  }
  const rootStep = steps.at(-1)
  expect(rootStep?.kind).toBe('command')
  if (rootStep?.kind === 'command') {
    expect(rootStep.spec.cwd).toBe(root)
  }
  const joined = summary.join('\n')
  expect(joined).not.toContain('acceptance')
  expect(joined).not.toContain('sample-product')
})
