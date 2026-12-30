import { expect, test } from 'bun:test'
import {
  containerIdSpec,
  dockerSpec,
  execSpec,
  inspectNetworksSpec,
  inspectPortsSpec,
  inspectStateSpec,
} from './commands'

const env = { PATH: '/usr/bin' }

test('container lookup filters by Compose project and service labels', () => {
  expect(
    containerIdSpec({
      service: 'backend',
      projectName: 'production-smoke-1-standalone',
      root: '/repo',
      env,
    }),
  ).toEqual({
    name: 'find backend container',
    command: 'docker',
    args: [
      'ps',
      '-aq',
      '--filter',
      'label=com.docker.compose.project=production-smoke-1-standalone',
      '--filter',
      'label=com.docker.compose.service=backend',
    ],
    cwd: '/repo',
    env,
  })
})

test('inspect, exec, and log specs target the container id', () => {
  expect(inspectStateSpec({ containerId: 'cid', root: '/repo', env }).args).toEqual([
    'inspect',
    '--format',
    '{{json .State}}',
    'cid',
  ])
  expect(inspectPortsSpec({ containerId: 'cid', root: '/repo', env }).args).toEqual([
    'inspect',
    '--format',
    '{{json .HostConfig.PortBindings}}',
    'cid',
  ])
  expect(inspectNetworksSpec({ containerId: 'cid', root: '/repo', env }).args).toEqual([
    'inspect',
    '--format',
    '{{json .NetworkSettings.Networks}}',
    'cid',
  ])
  expect(
    execSpec({ containerId: 'cid', args: ['id', '-u'], root: '/repo', env }),
  ).toEqual({
    name: 'container exec id',
    command: 'docker',
    args: ['exec', 'cid', 'id', '-u'],
    cwd: '/repo',
    env,
  })
})

test('dockerSpec returns the shared command shape', () => {
  expect(
    dockerSpec({ name: 'echo', root: '/repo', env, args: ['version'] }),
  ).toEqual({
    name: 'echo',
    command: 'docker',
    args: ['version'],
    cwd: '/repo',
    env,
  })
})
