import { expect, test } from 'bun:test'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import {
  assertProjectAbsent,
  assertValidProjectName,
  formatProjectResources,
  inspectProjectResources,
  projectResourceSpecs,
} from './docker-project'

const env = { PATH: '/usr/bin' }

test('assertValidProjectName accepts valid Compose project names and rejects invalid ones', () => {
  expect(() => assertValidProjectName('benchmark-123')).not.toThrow()
  expect(() => assertValidProjectName('benchmark_123')).not.toThrow()
  expect(() => assertValidProjectName('Benchmark')).toThrow(
    'Invalid Docker Compose project name "Benchmark"',
  )
  expect(() => assertValidProjectName('-benchmark')).toThrow(
    'Invalid Docker Compose project name "-benchmark"',
  )
})

test('projectResourceSpecs queries containers, volumes, and networks by Compose project label', () => {
  expect(
    projectResourceSpecs('benchmark-1', '/tmp/copy', env).map((entry) => ({
      kind: entry.kind,
      args: entry.spec.args,
      cwd: entry.spec.cwd,
      env: entry.spec.env,
    })),
  ).toEqual([
    {
      kind: 'containers',
      args: [
        'ps',
        '-aq',
        '--filter',
        'label=com.docker.compose.project=benchmark-1',
      ],
      cwd: '/tmp/copy',
      env,
    },
    {
      kind: 'volumes',
      args: [
        'volume',
        'ls',
        '-q',
        '--filter',
        'label=com.docker.compose.project=benchmark-1',
      ],
      cwd: '/tmp/copy',
      env,
    },
    {
      kind: 'networks',
      args: [
        'network',
        'ls',
        '-q',
        '--filter',
        'label=com.docker.compose.project=benchmark-1',
      ],
      cwd: '/tmp/copy',
      env,
    },
  ])
})

test('inspectProjectResources parses ids and reports only non-empty resource kinds', async () => {
  const runner = async (spec: CommandSpec): Promise<CommandResult> => {
    if (spec.args.includes('ps')) {
      return { status: 0, stdout: 'container-a\ncontainer-b\n', stderr: '' }
    }
    if (spec.args.includes('volume')) {
      return { status: 0, stdout: '\n', stderr: '' }
    }
    return { status: 0, stdout: 'network-a\n', stderr: '' }
  }
  expect(
    await inspectProjectResources('benchmark-1', '/tmp/copy', env, runner),
  ).toEqual([
    { kind: 'containers', ids: ['container-a', 'container-b'] },
    { kind: 'networks', ids: ['network-a'] },
  ])
})

test('inspectProjectResources fails when Docker inspection fails', async () => {
  const runner = async (): Promise<CommandResult> => ({
    status: 1,
    stdout: '',
    stderr: 'daemon unavailable',
  })
  await expect(
    inspectProjectResources('benchmark-1', '/tmp/copy', env, runner),
  ).rejects.toThrow(
    'Could not inspect Docker resources for project benchmark-1: daemon unavailable',
  )
})

test('assertProjectAbsent resolves for a clean project and refuses one with resources', async () => {
  const empty = async (): Promise<CommandResult> => ({
    status: 0,
    stdout: '',
    stderr: '',
  })
  await expect(
    assertProjectAbsent('benchmark-1', '/tmp/copy', env, empty),
  ).resolves.toBeUndefined()

  const busy = async (spec: CommandSpec): Promise<CommandResult> => ({
    status: 0,
    stdout: spec.args.includes('ps') ? 'abc123\n' : '',
    stderr: '',
  })
  await expect(
    assertProjectAbsent('benchmark-1', '/tmp/copy', env, busy),
  ).rejects.toThrow(
    'Docker resources already exist for benchmark project benchmark-1: containers for benchmark-1: abc123',
  )
})

test('formatProjectResources lists each resource kind with ids', () => {
  expect(
    formatProjectResources('benchmark-1', [
      { kind: 'containers', ids: ['a', 'b'] },
      { kind: 'volumes', ids: ['v'] },
    ]),
  ).toBe(
    'containers for benchmark-1: a, b; volumes for benchmark-1: v',
  )
})
