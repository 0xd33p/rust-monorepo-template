import { expect, test } from 'bun:test'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { cleanupOnboardingWorkspace } from './onboarding-cleanup'

const env = { PATH: '/usr/bin', COMPOSE_PROJECT_NAME: 'benchmark-1' }

test('cleanupOnboardingWorkspace runs compose down, verifies no resources remain, and removes the directory', async () => {
  const specs: CommandSpec[] = []
  const removed: string[] = []
  await cleanupOnboardingWorkspace({
    root: '/tmp/copy',
    projectName: 'benchmark-1',
    env,
    runCommand: async (spec) => {
      specs.push(spec)
      return { status: 0, stdout: '', stderr: '' }
    },
    removeDir: async (path) => {
      removed.push(path)
    },
  })
  expect(specs).toHaveLength(4)
  expect(specs[0]).toEqual({
    name: 'compose down',
    command: 'docker',
    args: ['compose', '-p', 'benchmark-1', 'down', '-v', '--remove-orphans'],
    cwd: '/tmp/copy',
    env,
  })
  expect(specs.slice(1).map((spec) => spec.args[0])).toEqual([
    'ps',
    'volume',
    'network',
  ])
  expect(removed).toEqual(['/tmp/copy'])
})

test('cleanupOnboardingWorkspace reports compose and leftover failures but still removes the directory', async () => {
  const removed: string[] = []
  let message = ''
  try {
    await cleanupOnboardingWorkspace({
      root: '/tmp/copy',
      projectName: 'benchmark-1',
      env,
      runCommand: async (spec): Promise<CommandResult> => {
        if (spec.name === 'compose down') {
          return { status: 1, stdout: '', stderr: 'daemon error' }
        }
        if (spec.args.includes('ps')) {
          return { status: 0, stdout: 'container-1\n', stderr: '' }
        }
        return { status: 0, stdout: '', stderr: '' }
      },
      removeDir: async (path) => {
        removed.push(path)
      },
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Benchmark cleanup failed:')
  expect(message).toContain(
    'docker compose down failed with code 1: daemon error',
  )
  expect(message).toContain(
    'Docker resources remain: containers for benchmark-1: container-1',
  )
  expect(removed).toEqual(['/tmp/copy'])
})

test('cleanupOnboardingWorkspace reports Docker inspection and directory removal failures', async () => {
  let message = ''
  try {
    await cleanupOnboardingWorkspace({
      root: '/tmp/copy',
      projectName: 'benchmark-1',
      env,
      runCommand: async (spec): Promise<CommandResult> => {
        if (spec.name === 'compose down') {
          return { status: 0, stdout: '', stderr: '' }
        }
        return { status: 1, stdout: '', stderr: 'inspect failed', }
      },
      removeDir: async () => {
        throw new Error('permission denied')
      },
    })
  } catch (error) {
    message = (error as Error).message
  }
  expect(message).toContain('Could not inspect Docker resources')
  expect(message).toContain('inspect failed')
  expect(message).toContain('Could not remove /tmp/copy: permission denied')
})
