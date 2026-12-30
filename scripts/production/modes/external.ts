import type { CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'
import type {
  ModeResources,
  ProductionImages,
  RunningStack,
} from '../types'
import {
  runNamedChecks,
  type CheckRunResult,
  type NamedCheck,
} from '../checks/checks'
import type { LabelValue } from '../docker/peer-commands'
import type { CommandContext } from '../docker/stack'
import { buildExternalHttpChecks } from './external-http'
import {
  checkTrustedProxyClientIps,
  prepareExternalProxyPeers,
} from './external-proxy'

export interface ExternalCheckOptions {
  root: string
  env: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  stack: RunningStack
  images: ProductionImages
  proxySubnet: string
  helperNetworkName: string
  trustedHelperName: string
  untrustedHelperName: string
  smokeLabel: LabelValue
  resources: ModeResources
  log: (line: string) => void
}

export async function runExternalChecks(
  options: ExternalCheckOptions,
): Promise<CheckRunResult[]> {
  const context: CommandContext = {
    root: options.root,
    env: options.env,
    runCommand: options.runCommand,
  }
  const { proxyOrigin, appOrigin } = await prepareExternalProxyPeers({
    root: options.root,
    env: options.env,
    runCommand: options.runCommand,
    stack: options.stack,
    images: options.images,
    proxySubnet: options.proxySubnet,
    helperNetworkName: options.helperNetworkName,
    trustedHelperName: options.trustedHelperName,
    untrustedHelperName: options.untrustedHelperName,
    smokeLabel: options.smokeLabel,
    resources: options.resources,
  })
  const checks: NamedCheck[] = [
    ...buildExternalHttpChecks({
      context,
      ids: options.stack.ids,
      proxyOrigin,
      appOrigin,
      trustedHelperName: options.trustedHelperName,
      untrustedHelperName: options.untrustedHelperName,
    }),
    {
      name: 'trusted proxy client IP buckets',
      run: () =>
        checkTrustedProxyClientIps({
          context,
          proxyOrigin,
          appOrigin,
          trustedHelperName: options.trustedHelperName,
          untrustedHelperName: options.untrustedHelperName,
        }),
    },
  ]
  return runNamedChecks(checks, options.log)
}
