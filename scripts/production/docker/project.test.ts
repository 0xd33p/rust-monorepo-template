import { expect, test } from 'bun:test'
import { assertProductionProjectAbsent } from './project'

test('assertProductionProjectAbsent names the production smoke project and command', async () => {
  await expect(
    assertProductionProjectAbsent(
      'production-smoke-1-standalone',
      '/repo',
      { PATH: '/usr/bin' },
      async (spec) => ({
        status: 0,
        stdout: spec.args.includes('ps') ? 'container-id\n' : '',
        stderr: '',
      }),
    ),
  ).rejects.toThrow(
    'Docker resources already exist for production smoke project production-smoke-1-standalone',
  )
  await expect(
    assertProductionProjectAbsent(
      'production-smoke-1-standalone',
      '/repo',
      { PATH: '/usr/bin' },
      async (spec) => ({
        status: 0,
        stdout: spec.args.includes('ps') ? 'container-id\n' : '',
        stderr: '',
      }),
    ),
  ).rejects.toThrow('rerunning bun run production')
})
