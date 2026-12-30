import { errorMessage } from '../../errors'
import { cleanupProductionRun } from '../docker/cleanup'
import { startComposeStack } from '../docker/stack'
import type { ProductionFinalizer } from '../finalizer'
import {
  productionPortTargets,
  waitForProductionPortsFree,
} from '../setup/ports'
import type {
  ModeResources,
  ProductionImages,
  ProductionPorts,
  RegisterCleanup,
} from '../types'
import { runStep } from '../checks/checks'
import { runExternalChecks } from './external'
import { runStandaloneChecks } from './standalone'
import type { CommandResult } from '../../command-runner'
import type { CommandSpec } from '../../command-specs'

export interface ModeRunBase {
  root: string
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  projectName: string
  envFile: string
  composeEnv: NodeJS.ProcessEnv
  log: (line: string) => void
  finalizer: ProductionFinalizer
}

export interface StandaloneRunOptions extends ModeRunBase {
  ports: ProductionPorts
  expectedMigrationCount: number
  registerCleanup: RegisterCleanup
}

export async function runStandaloneMode(
  options: StandaloneRunOptions,
): Promise<number> {
  const resources: ModeResources = {
    stacks: [
      {
        projectName: options.projectName,
        mode: 'standalone',
        envFile: options.envFile,
      },
    ],
    helperContainers: [],
    networks: [],
  }
  options.finalizer.setActiveCleanup(async () => {
    const errors: string[] = []
    try {
      await cleanupProductionRun({
        root: options.root,
        env: options.composeEnv,
        runCommand: options.runCommand,
        stacks: resources.stacks,
        helperContainers: resources.helperContainers,
        networks: resources.networks,
        log: options.log,
      })
    } catch (error) {
      errors.push(errorMessage(error))
    }
    try {
      await waitForProductionPortsFree(productionPortTargets(options.ports))
    } catch (error) {
      errors.push(errorMessage(error))
    }
    if (errors.length > 0) {
      throw new Error(errors.join('\n'))
    }
  })
  options.log('[production] starting standalone stack...')
  const stack = await runStep('start standalone stack', () =>
    startComposeStack({
      root: options.root,
      env: options.composeEnv,
      runCommand: options.runCommand,
      projectName: options.projectName,
      envFile: options.envFile,
      mode: 'standalone',
    }),
  )
  const results = await runStandaloneChecks({
    root: options.root,
    env: options.composeEnv,
    runCommand: options.runCommand,
    registerCleanup: options.registerCleanup,
    stack,
    ports: options.ports,
    expectedMigrationCount: options.expectedMigrationCount,
    log: options.log,
  })
  await options.finalizer.runActiveCleanup()
  return results.length
}

export interface ExternalRunOptions extends ModeRunBase {
  images: ProductionImages
  proxySubnet: string
  helperNetworkName: string
  trustedHelperName: string
  untrustedHelperName: string
  smokeLabel: { key: string; value: string }
}

export async function runExternalMode(
  options: ExternalRunOptions,
): Promise<number> {
  const resources: ModeResources = {
    stacks: [
      {
        projectName: options.projectName,
        mode: 'external',
        envFile: options.envFile,
      },
    ],
    helperContainers: [],
    networks: [],
  }
  options.finalizer.setActiveCleanup(() =>
    cleanupProductionRun({
      root: options.root,
      env: options.composeEnv,
      runCommand: options.runCommand,
      stacks: resources.stacks,
      helperContainers: resources.helperContainers,
      networks: resources.networks,
      smokeLabel: options.smokeLabel,
      log: options.log,
    }),
  )
  options.log('[production] starting external-proxy stack...')
  const stack = await runStep('start external-proxy stack', () =>
    startComposeStack({
      root: options.root,
      env: options.composeEnv,
      runCommand: options.runCommand,
      projectName: options.projectName,
      envFile: options.envFile,
      mode: 'external',
    }),
  )
  const results = await runExternalChecks({
    root: options.root,
    env: options.composeEnv,
    runCommand: options.runCommand,
    stack,
    images: options.images,
    proxySubnet: options.proxySubnet,
    helperNetworkName: options.helperNetworkName,
    trustedHelperName: options.trustedHelperName,
    untrustedHelperName: options.untrustedHelperName,
    smokeLabel: options.smokeLabel,
    resources,
    log: options.log,
  })
  await options.finalizer.runActiveCleanup()
  return results.length
}
