import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import {
  prepareOnboardingWorkspace,
  rewriteComposePorts,
  rewriteEnvExample,
} from './onboarding-copy'
import type { OnboardingPorts } from './types'

const ports: OnboardingPorts = {
  backend: 3000,
  frontend: 5173,
  postgres: 61001,
  mailpitSmtp: 61002,
  mailpitHttp: 61003,
}

const envExample = [
  '# local development',
  'BIND_ADDR=127.0.0.1:3000',
  'DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter',
  'APP_ORIGIN=http://localhost:5173',
  'SMTP_PORT=1025',
  'SQLX_OFFLINE=false',
  '',
].join('\n')

const compose = [
  'services:',
  '  postgres:',
  '    ports:',
  '      - "127.0.0.1:5432:5432"',
  '  mailpit:',
  '    ports:',
  '      - "127.0.0.1:1025:1025"',
  '      - "127.0.0.1:8025:8025"',
  '',
].join('\n')

function projectRunner() {
  const specs: CommandSpec[] = []
  const runCommand = async (spec: CommandSpec): Promise<CommandResult> => {
    specs.push(spec)
    return { status: 0, stdout: '', stderr: '' }
  }
  return { specs, runCommand }
}

test('rewriteEnvExample remaps every local port while keeping other lines', () => {
  const updated = rewriteEnvExample(envExample, ports)
  expect(updated).toBe(
    [
      '# local development',
      'BIND_ADDR=127.0.0.1:3000',
      'DATABASE_URL=postgres://starter:starter@127.0.0.1:61001/starter',
      'APP_ORIGIN=http://localhost:5173',
      'SMTP_PORT=61002',
      'SQLX_OFFLINE=false',
      '',
    ].join('\n'),
  )
  expect(() => rewriteEnvExample('BIND_ADDR=127.0.0.1:3000\n', ports)).toThrow(
    'Expected DATABASE_URL in backend/.env.example.',
  )
  expect(() =>
    rewriteEnvExample(envExample.replace('APP_ORIGIN=http://localhost:5173\n', ''), ports),
  ).toThrow('Expected APP_ORIGIN in backend/.env.example.')
})

test('rewriteEnvExample rejects a missing key and an unexpected database URL', () => {
  expect(() =>
    rewriteEnvExample(envExample.replace('SMTP_PORT=1025\n', ''), ports),
  ).toThrow('Expected SMTP_PORT in backend/.env.example.')
  expect(() =>
    rewriteEnvExample(
      envExample.replace(
        'DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter',
        'DATABASE_URL=postgres://starter:starter@localhost/starter',
      ),
      ports,
    ),
  ).toThrow('DATABASE_URL in backend/.env.example has an unexpected shape')
})

test('rewriteComposePorts remaps postgres and mailpit host ports and fails on drift', () => {
  const updated = rewriteComposePorts(compose, ports)
  expect(updated).toContain('- "127.0.0.1:61001:5432"')
  expect(updated).toContain('- "127.0.0.1:61002:1025"')
  expect(updated).toContain('- "127.0.0.1:61003:8025"')
  expect(updated).not.toContain('5432:5432')
  expect(() =>
    rewriteComposePorts(
      compose.replace('      - "127.0.0.1:8025:8025"\n', ''),
      ports,
    ),
  ).toThrow('compose.yaml is missing the expected port mapping for 8025.')
})

test('prepareOnboardingWorkspace extracts a copy, rewrites ports, and cleans up', async () => {
  const tempParent = await mkdtemp(join(tmpdir(), 'benchmark-prepare-test-'))
  try {
    const { specs, runCommand } = projectRunner()
    const registered: Array<() => Promise<void> | void> = []
    let copyDestination = ''
    const workspace = await prepareOnboardingWorkspace('/tmp/source', {
      tempParent,
      processEnv: { PATH: '/usr/bin' },
      runCommand,
      allocatePorts: async () => ports,
      projectName: () => 'benchmark-test',
      checkPortFree: async () => false,
      copyRepository: async (_repoRoot, dest) => {
        copyDestination = dest
        await mkdir(join(dest, 'backend'), { recursive: true })
        await writeFile(join(dest, 'backend', '.env.example'), envExample)
        await writeFile(join(dest, 'compose.yaml'), compose)
      },
      registerCleanup: (cleanup) => {
        registered.push(cleanup)
        return () => {
          const index = registered.indexOf(cleanup)
          if (index >= 0) {
            registered.splice(index, 1)
          }
        }
      },
    })
    expect(workspace.root).toBe(copyDestination)
    expect(workspace.root.startsWith(tempParent)).toBe(true)
    expect(workspace.projectName).toBe('benchmark-test')
    expect(workspace.env).toEqual({
      PATH: '/usr/bin',
      COMPOSE_PROJECT_NAME: 'benchmark-test',
    })
    expect(workspace.healthUrl).toBe('http://127.0.0.1:3000/api/health')
    expect(workspace.frontendUrl).toBe('http://127.0.0.1:5173')
    expect(registered).toEqual([workspace.cleanup])
    expect(
      await readFile(join(workspace.root, 'backend', '.env.example'), 'utf8'),
    ).toContain('DATABASE_URL=postgres://starter:starter@127.0.0.1:61001/starter')
    expect(await readFile(join(workspace.root, 'compose.yaml'), 'utf8')).toContain(
      '- "127.0.0.1:61003:8025"',
    )
    expect(specs).toHaveLength(3)
    expect(specs.every((spec) => spec.args.includes('--filter'))).toBe(true)

    await workspace.cleanup()
    expect(existsSync(workspace.root)).toBe(false)
    expect(registered).toEqual([])
    const down = specs.find((spec) => spec.args.includes('down'))
    expect(down).toEqual({
      name: 'compose down',
      command: 'docker',
      args: ['compose', '-p', 'benchmark-test', 'down', '-v', '--remove-orphans'],
      cwd: workspace.root,
      env: { PATH: '/usr/bin', COMPOSE_PROJECT_NAME: 'benchmark-test' },
    })
    const afterCleanup = specs.length
    await workspace.cleanup()
    expect(specs).toHaveLength(afterCleanup)
  } finally {
    await rm(tempParent, { recursive: true, force: true })
  }
})

test('prepareOnboardingWorkspace refuses a busy port before creating a copy', async () => {
  const tempParent = await mkdtemp(join(tmpdir(), 'benchmark-prepare-test-'))
  try {
    const { specs, runCommand } = projectRunner()
    let copied = false
    await expect(
      prepareOnboardingWorkspace('/tmp/source', {
        tempParent,
        runCommand,
        allocatePorts: async () => ports,
        projectName: () => 'benchmark-test',
        checkPortFree: async (host, port) =>
          host === '127.0.0.1' && port === 5173,
        copyRepository: () => {
          copied = true
        },
      }),
    ).rejects.toThrow(
      'frontend port 127.0.0.1:5173 is already in use. Stop the process listening on that port and rerun bun run benchmark.',
    )
    expect(copied).toBe(false)
    expect(specs).toHaveLength(0)
  } finally {
    await rm(tempParent, { recursive: true, force: true })
  }
})

test('prepareOnboardingWorkspace refuses existing project resources and removes a failed copy', async () => {
  const tempParent = await mkdtemp(join(tmpdir(), 'benchmark-prepare-test-'))
  try {
    const busyRunner = async (spec: CommandSpec): Promise<CommandResult> => ({
      status: 0,
      stdout: spec.args.includes('ps') ? 'old-container\n' : '',
      stderr: '',
    })
    await expect(
      prepareOnboardingWorkspace('/tmp/source', {
        tempParent,
        runCommand: busyRunner,
        allocatePorts: async () => ports,
        projectName: () => 'benchmark-test',
        checkPortFree: async () => false,
        copyRepository: () => {
          throw new Error('unexpected copy')
        },
      }),
    ).rejects.toThrow(
      'Docker resources already exist for benchmark project benchmark-test: containers for benchmark-test: old-container',
    )

    const { runCommand } = projectRunner()
    let failedRoot = ''
    await expect(
      prepareOnboardingWorkspace('/tmp/source', {
        tempParent,
        runCommand,
        allocatePorts: async () => ports,
        projectName: () => 'benchmark-test',
        checkPortFree: async () => false,
        copyRepository: async (_repoRoot, dest) => {
          failedRoot = dest
          await mkdir(join(dest, 'backend'), { recursive: true })
          await writeFile(join(dest, 'backend', '.env.example'), envExample)
        },
      }),
    ).rejects.toThrow()
    expect(failedRoot).not.toBe('')
    expect(existsSync(failedRoot)).toBe(false)
  } finally {
    await rm(tempParent, { recursive: true, force: true })
  }
})
