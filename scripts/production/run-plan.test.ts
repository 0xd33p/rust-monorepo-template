import { expect, test } from 'bun:test'
import { createProductionRunPlan } from './run-plan'

test('createProductionRunPlan derives isolated project, network, helper names and smoke label', () => {
  expect(createProductionRunPlan({ pid: 42, now: 1234, suffix: 'abcd' })).toEqual({
    runId: 'production-smoke-42-ya-abcd',
    standaloneProject: 'production-smoke-42-ya-abcd-standalone',
    externalProject: 'production-smoke-42-ya-abcd-external',
    smokeLabel: { key: 'app.production-smoke', value: 'production-smoke-42-ya-abcd' },
    helperNetworkName: 'production-smoke-42-ya-abcd-proxy',
    trustedHelperName: 'production-smoke-42-ya-abcd-trusted',
    untrustedHelperName: 'production-smoke-42-ya-abcd-untrusted',
  })
})

test('createProductionRunPlan generates distinct run ids when called twice', () => {
  const first = createProductionRunPlan()
  const second = createProductionRunPlan()
  expect(first.runId).not.toBe(second.runId)
  expect(first.runId).toMatch(/^production-smoke-\d+-[a-z0-9]+-[0-9a-f]{6}$/)
})
