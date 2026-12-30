import { expect, test } from 'bun:test'
import {
  parseContainerNetworks,
  parseContainerState,
  parsePublishedPorts,
  parseSingleContainerId,
} from './parsers'

test('parseSingleContainerId requires exactly one id', () => {
  expect(parseSingleContainerId('\nabc\n', 'web')).toBe('abc')
  expect(() => parseSingleContainerId('', 'web')).toThrow(
    'Expected exactly one web container, found 0.',
  )
  expect(() => parseSingleContainerId('a\nb\n', 'web')).toThrow(
    'Expected exactly one web container, found 2.',
  )
})

test('parseContainerState handles health and exit code fields', () => {
  expect(
    parseContainerState(
      JSON.stringify({
        Status: 'running',
        ExitCode: 0,
        Health: { Status: 'healthy' },
      }),
    ),
  ).toEqual({ status: 'running', exitCode: 0, health: 'healthy' })
  expect(
    parseContainerState(JSON.stringify({ Status: 'exited', ExitCode: 0 })),
  ).toEqual({ status: 'exited', exitCode: 0, health: null })
  expect(() => parseContainerState('')).toThrow('Unexpected container state')
  expect(() =>
    parseContainerState(JSON.stringify({ Status: 'running', ExitCode: 'x' })),
  ).toThrow('Unexpected container state')
})

test('parsePublishedPorts returns bindings and rejects malformed output', () => {
  expect(parsePublishedPorts('{}')).toEqual([])
  expect(parsePublishedPorts('null')).toEqual([])
  expect(
    parsePublishedPorts(
      JSON.stringify({
        '80/tcp': [{ HostIp: '0.0.0.0', HostPort: '41000' }],
        '443/tcp': [
          { HostIp: '0.0.0.0', HostPort: '41001' },
          { HostIp: '::', HostPort: '41001' },
        ],
      }),
    ),
  ).toEqual([
    { containerPort: '80/tcp', hostIp: '0.0.0.0', hostPort: '41000' },
    { containerPort: '443/tcp', hostIp: '0.0.0.0', hostPort: '41001' },
    { containerPort: '443/tcp', hostIp: '::', hostPort: '41001' },
  ])
  expect(() => parsePublishedPorts('[]')).toThrow(
    'Unexpected published ports output',
  )
  expect(() =>
    parsePublishedPorts(JSON.stringify({ '80/tcp': ['x'] })),
  ).toThrow('Unexpected published ports output')
})

test('parseContainerNetworks returns named networks with IP addresses', () => {
  expect(
    parseContainerNetworks(
      JSON.stringify({
        app: { IPAddress: '172.31.4.3' },
        proxy: { IPAddress: '172.31.5.2' },
      }),
    ),
  ).toEqual([
    { name: 'app', ipAddress: '172.31.4.3' },
    { name: 'proxy', ipAddress: '172.31.5.2' },
  ])
  expect(() => parseContainerNetworks('')).toThrow(
    'Unexpected container network output',
  )
  expect(() =>
    parseContainerNetworks(JSON.stringify({ app: { IPAddress: 3 } })),
  ).toThrow('Unexpected container network output')
})
