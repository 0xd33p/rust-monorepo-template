import { expect, test } from 'bun:test'
import {
  createNetworkSpec,
  removeContainersSpec,
  removeNetworkSpec,
  runHelperContainerSpec,
  smokeLabelListSpecs,
} from './peer-commands'

const env = { PATH: '/usr/bin' }

test('network, helper container, and smoke label specs construct expected docker commands', () => {
  expect(
    createNetworkSpec({
      name: 'proxy',
      subnet: '172.31.5.0/24',
      label: { key: 'app.production-smoke', value: 'run-1' },
      root: '/repo',
      env,
    }).args,
  ).toEqual([
    'network',
    'create',
    '--driver',
    'bridge',
    '--subnet',
    '172.31.5.0/24',
    '--label',
    'app.production-smoke=run-1',
    'proxy',
  ])
  expect(
    runHelperContainerSpec({
      name: 'helper',
      image: 'app-backend:local',
      network: 'proxy',
      label: { key: 'app.production-smoke', value: 'run-1' },
      root: '/repo',
      env,
    }).args,
  ).toEqual([
    'run',
    '-d',
    '--name',
    'helper',
    '--network',
    'proxy',
    '--label',
    'app.production-smoke=run-1',
    '--entrypoint',
    'sleep',
    'app-backend:local',
    '300',
  ])
  expect(removeContainersSpec({ names: ['a', 'b'], root: '/repo', env }).args).toEqual([
    'rm',
    '-f',
    'a',
    'b',
  ])
  expect(removeNetworkSpec({ name: 'proxy', root: '/repo', env }).args).toEqual([
    'network',
    'rm',
    'proxy',
  ])
  expect(
    smokeLabelListSpecs({
      label: { key: 'app.production-smoke', value: 'run-1' },
      root: '/repo',
      env,
    }).map((spec) => spec.args),
  ).toEqual([
    ['ps', '-aq', '--filter', 'label=app.production-smoke=run-1'],
    ['network', 'ls', '-q', '--filter', 'label=app.production-smoke=run-1'],
  ])
})
