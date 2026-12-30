import { randomBytes } from 'node:crypto'

export interface ProductionRunPlan {
  runId: string
  standaloneProject: string
  externalProject: string
  smokeLabel: { key: string; value: string }
  helperNetworkName: string
  trustedHelperName: string
  untrustedHelperName: string
}

export interface ProductionRunPlanOptions {
  pid?: number
  now?: number
  suffix?: string
}

export function createProductionRunPlan(
  options: ProductionRunPlanOptions = {},
): ProductionRunPlan {
  const pid = options.pid ?? process.pid
  const timestamp = (options.now ?? Date.now()).toString(36)
  const suffix = options.suffix ?? randomBytes(3).toString('hex')
  const runId = `production-smoke-${pid}-${timestamp}-${suffix}`
  return {
    runId,
    standaloneProject: `${runId}-standalone`,
    externalProject: `${runId}-external`,
    smokeLabel: { key: 'app.production-smoke', value: runId },
    helperNetworkName: `${runId}-proxy`,
    trustedHelperName: `${runId}-trusted`,
    untrustedHelperName: `${runId}-untrusted`,
  }
}
