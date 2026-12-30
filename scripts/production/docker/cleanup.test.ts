import { expect, test } from 'bun:test'
import type { CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'
import { cleanupProductionRun } from './cleanup'

const env = { PATH: '/usr/bin', COMPOSE_PROJECT_NAME: 'production-smoke-1' }
const ok: CommandResult = { status: 0, stdout: '', stderr: '' }

test('cleanupProductionRun removes helpers before compose down, then networks, verifies, and removes the temp dir', async () => {
  const specs: CommandSpec[] = []
  const removed: string[] = []
  await cleanupProductionRun({
    root: '/repo',
    env,
    runCommand: async (spec) => {
      specs.push(spec)
      return ok
    },
    stacks: [
      {
        projectName: 'production-smoke-1-standalone',
        mode: 'standalone',
        envFile: '/tmp/run/standalone.env',
      },
      {
        projectName: 'production-smoke-1-external',
        mode: 'external',
        envFile: '/tmp/run/external.env',
      },
    ],
    helperContainers: ['smoke-trusted', 'smoke-untrusted'],
    networks: ['smoke-proxy'],
    smokeLabel: { key: 'app.production-smoke', value: 'run-1' },
    tempDir: '/tmp/run',
    removeDir: async (path) => {
      removed.push(path)
    },
  })
  expect(specs.map((spec) => spec.name)).toEqual([
    'remove helper containers',
    'compose down external',
    'compose down standalone',
    'remove network smoke-proxy',
    'inspect containers',
    'inspect volumes',
    'inspect networks',
    'inspect containers',
    'inspect volumes',
    'inspect networks',
    'inspect smoke containers',
    'inspect smoke networks',
  ])
  expect(specs[0].args).toEqual(['rm', '-f', 'smoke-trusted', 'smoke-untrusted'])
  expect(specs[1].args).toContain('compose.production.yaml')
  expect(specs[1].args).not.toContain('compose.production.standalone.yaml')
  expect(specs[2].args).toContain('compose.production.standalone.yaml')
  expect(specs[3].args).toEqual(['network', 'rm', 'smoke-proxy'])
  expect(removed).toEqual(['/tmp/run'])
})

test('cleanupProductionRun ignores missing resources but reports failures and still removes the temp dir', async () => {
  const removed: string[] = []
  let message = ''
  try {
    await cleanupProductionRun({
      root: '/repo',
      env,
      runCommand: async (spec): Promise<CommandResult> => {
        if (spec.name === 'remove helper containers') {
          return {
            status: 1,
            stdout: '',
            stderr: 'Error response from daemon: No such container: gone',
          }
        }
        if (spec.name === 'compose down standalone') {
          return { status: 1, stdout: '', stderr: 'daemon error' }
        }
        if (spec.name === 'remove network smoke-proxy') {
          return {
            status: 1,
            stdout: '',
            stderr: 'Error response from daemon: network smoke-proxy not found',
          }
        }
        if (spec.name === 'inspect containers' && spec.cwd === '/repo') {
          return { status: 0, stdout: 'abc123\n', stderr: '' }
        }
        if (spec.name === 'inspect smoke containers') {
          return { status: 0, stdout: 'dead-helper\n', stderr: '' }
        }
        if (spec.name === 'inspect smoke networks') {
          return { status: 0, stdout: 'dead-net\n', stderr: '' }
        }
        if (spec.args[0] === 'ps' && spec.args.includes('-aq') === false) {
          return { status: 0, stdout: '', stderr: '' }
        }
        if (spec.name === 'inspect containers') {
          return { status: 0, stdout: '', stderr: '' }
        }
        return ok
      },
      stacks: [
        {
          projectName: 'production-smoke-1-standalone',
          mode: 'standalone',
          envFile: '/tmp/run/standalone.env',
        },
      ],
      helperContainers: ['gone'],
      networks: ['smoke-proxy'],
      smokeLabel: { key: 'app.production-smoke', value: 'run-1' },
      tempDir: '/tmp/run',
      removeDir: async (path) => {
        removed.push(path)
        throw new Error('permission denied')
      },
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Production cleanup failed:')
  expect(message).toContain('failed with code 1: daemon error')
  expect(message).toContain('Smoke containers remain: dead-helper')
  expect(message).toContain('Smoke networks remain: dead-net')
  expect(message).toContain('Could not remove /tmp/run: permission denied')
  expect(removed).toEqual(['/tmp/run'])
})

test('cleanupProductionRun reports leftover project resources and inspection errors', async () => {
  let message = ''
  try {
    await cleanupProductionRun({
      root: '/repo',
      env,
      runCommand: async (spec): Promise<CommandResult> => {
        if (spec.name === 'inspect containers') {
          return { status: 1, stdout: '', stderr: 'inspect failed' }
        }
        return ok
      },
      stacks: [
        {
          projectName: 'production-smoke-1-standalone',
          mode: 'standalone',
          envFile: '/tmp/run/standalone.env',
        },
      ],
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain(
    'Could not inspect Docker resources for project production-smoke-1-standalone: inspect failed',
  )
})
