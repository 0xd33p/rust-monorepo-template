import { expect, test } from 'bun:test'
import {
  composeBuildSpec,
  composeDownSpec,
  composeFiles,
  composeUpSpec,
} from './compose'

const env = { PATH: '/usr/bin', COMPOSE_PROJECT_NAME: 'production-smoke-1' }

test('composeFiles selects the standalone override only for standalone mode', () => {
  expect(composeFiles('standalone')).toEqual([
    'compose.production.yaml',
    'compose.production.standalone.yaml',
  ])
  expect(composeFiles('external')).toEqual(['compose.production.yaml'])
})

test('composeBuildSpec passes project, env file, and mode files before build', () => {
  expect(
    composeBuildSpec({
      root: '/repo',
      projectName: 'production-smoke-1-standalone',
      envFile: '/tmp/production-smoke/standalone.env',
      mode: 'standalone',
      env,
    }),
  ).toEqual({
    name: 'build production images',
    command: 'docker',
    args: [
      'compose',
      '-p',
      'production-smoke-1-standalone',
      '--env-file',
      '/tmp/production-smoke/standalone.env',
      '-f',
      'compose.production.yaml',
      '-f',
      'compose.production.standalone.yaml',
      'build',
      'backend',
      'web',
    ],
    cwd: '/repo',
    env,
  })
})

test('composeUpSpec omits the standalone override in external mode', () => {
  expect(
    composeUpSpec({
      root: '/repo',
      projectName: 'production-smoke-1-external',
      envFile: '/tmp/production-smoke/external.env',
      mode: 'external',
      env,
    }).args,
  ).toEqual([
    'compose',
    '-p',
    'production-smoke-1-external',
    '--env-file',
    '/tmp/production-smoke/external.env',
    '-f',
    'compose.production.yaml',
    'up',
    '-d',
  ])
})

test('composeDownSpec removes volumes and orphans with the same files and env', () => {
  expect(
    composeDownSpec({
      root: '/repo',
      projectName: 'production-smoke-1-standalone',
      envFile: '/tmp/production-smoke/standalone.env',
      mode: 'standalone',
      env,
    }),
  ).toEqual({
    name: 'compose down standalone',
    command: 'docker',
    args: [
      'compose',
      '-p',
      'production-smoke-1-standalone',
      '--env-file',
      '/tmp/production-smoke/standalone.env',
      '-f',
      'compose.production.yaml',
      '-f',
      'compose.production.standalone.yaml',
      'down',
      '-v',
      '--remove-orphans',
    ],
    cwd: '/repo',
    env,
  })
})
