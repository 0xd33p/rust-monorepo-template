import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertValidProjectName } from '../benchmark/docker-project'
import { errorMessage } from '../errors'
import {
  requireSuccess,
  runCommand as defaultRunCommand,
  type CommandResult,
} from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { assertPlaywrightChromiumInstalled } from './checks/browser'
import { runStep } from './checks/checks'
import { createProductionFinalizer } from './finalizer'
import { assertProductionProjectAbsent } from './docker/project'
import { listDockerSubnets } from './docker/stack'
import { runExternalMode, runStandaloneMode } from './modes/runner'
import { composeBuildSpec } from './setup/compose'
import {
  externalAuthIpMaxRequests,
  generatePostgresPassword,
  renderProductionEnv,
  resolveProductionImages,
  sanitizeComposeEnv,
  standaloneAuthIpMaxRequests,
} from './setup/env'
import {
  allocateProductionPorts,
  assertProductionPortsFree,
  productionPortTargets,
} from './setup/ports'
import { selectFreeSubnets } from './setup/subnet'
import { createProductionRunPlan } from './run-plan'
import type { RegisterCleanup } from './types'

export interface RunProductionSmokeOptions {
  root: string
  processEnv: NodeJS.ProcessEnv
  registerCleanup: RegisterCleanup
  log?: (line: string) => void
  runCommand?: (spec: CommandSpec) => Promise<CommandResult>
}

export interface ProductionSmokeSummary {
  runId: string
  standaloneChecks: number
  externalChecks: number
}

export async function runProductionSmoke(
  options: RunProductionSmokeOptions,
): Promise<ProductionSmokeSummary> {
  const log = options.log ?? ((line: string) => console.log(line))
  const runCommand = options.runCommand ?? defaultRunCommand
  const plan = createProductionRunPlan()
  const {
    runId,
    standaloneProject,
    externalProject,
    smokeLabel,
    helperNetworkName,
    trustedHelperName,
    untrustedHelperName,
  } = plan
  assertValidProjectName(standaloneProject)
  assertValidProjectName(externalProject)
  const tempDir = await mkdtemp(join(tmpdir(), 'production-smoke-'))
  const finalizer = createProductionFinalizer(tempDir, options.registerCleanup)
  const summary: ProductionSmokeSummary = {
    runId,
    standaloneChecks: 0,
    externalChecks: 0,
  }
  let failure: unknown

  try {
    const baseEnv = sanitizeComposeEnv(options.processEnv, runId)
    const images = resolveProductionImages(options.processEnv)
    const postgresPassword = generatePostgresPassword()
    const existingSubnets = await runStep('inspect Docker networks', () =>
      listDockerSubnets({ root: options.root, env: baseEnv, runCommand }),
    )
    const [appSubnet, proxySubnet] = selectFreeSubnets(existingSubnets, 2)
    const ports = await allocateProductionPorts()
    await runStep('allocate host ports', () =>
      assertProductionPortsFree(productionPortTargets(ports)),
    )
    await runStep('check Compose projects', async () => {
      await assertProductionProjectAbsent(
        standaloneProject,
        options.root,
        baseEnv,
        runCommand,
      )
      await assertProductionProjectAbsent(
        externalProject,
        options.root,
        baseEnv,
        runCommand,
      )
    })
    await runStep('check Playwright Chromium', async () => {
      assertPlaywrightChromiumInstalled()
    })
    const standaloneEnvFile = join(tempDir, 'standalone.env')
    const externalEnvFile = join(tempDir, 'external.env')
    await writeFile(
      standaloneEnvFile,
      renderProductionEnv({
        mode: 'standalone',
        ports,
        appSubnet,
        proxySubnet,
        postgresPassword,
        images,
        authIpMaxRequests: standaloneAuthIpMaxRequests,
      }),
    )
    await writeFile(
      externalEnvFile,
      renderProductionEnv({
        mode: 'external',
        ports,
        appSubnet,
        proxySubnet,
        postgresPassword,
        images,
        authIpMaxRequests: externalAuthIpMaxRequests,
      }),
    )
    const standaloneComposeEnv = sanitizeComposeEnv(
      options.processEnv,
      standaloneProject,
    )
    const externalComposeEnv = sanitizeComposeEnv(
      options.processEnv,
      externalProject,
    )
    const expectedMigrationCount = await runStep('count migrations', async () =>
      (await readdir(join(options.root, 'backend', 'migrations'))).filter(
        (name) => name.endsWith('.sql'),
      ).length,
    )
    log(
      `[production] run ${runId}: ports http=${ports.http} https=${ports.https}; subnets ${appSubnet}, ${proxySubnet}; images ${images.backend}, ${images.web}`,
    )

    log('[production] building production images...')
    await runStep('build production images', async () => {
      const spec = composeBuildSpec({
        root: options.root,
        projectName: standaloneProject,
        envFile: standaloneEnvFile,
        mode: 'standalone',
        env: standaloneComposeEnv,
      })
      requireSuccess(spec, await runCommand(spec))
    })

    summary.standaloneChecks = await runStandaloneMode({
      root: options.root,
      runCommand,
      projectName: standaloneProject,
      envFile: standaloneEnvFile,
      composeEnv: standaloneComposeEnv,
      log,
      finalizer,
      ports,
      expectedMigrationCount,
      registerCleanup: options.registerCleanup,
    })

    summary.externalChecks = await runExternalMode({
      root: options.root,
      runCommand,
      projectName: externalProject,
      envFile: externalEnvFile,
      composeEnv: externalComposeEnv,
      log,
      finalizer,
      images,
      proxySubnet,
      helperNetworkName,
      trustedHelperName,
      untrustedHelperName,
      smokeLabel,
    })
  } catch (error) {
    failure = error
  } finally {
    try {
      await finalizer.finalize()
    } catch (error) {
      failure = failure
        ? new Error(
            `${errorMessage(failure)}\n${errorMessage(error)}`,
            { cause: failure },
          )
        : error
    }
    finalizer.unregister()
  }
  if (failure) {
    throw failure
  }
  log(
    `[production] PASSED: standalone ${summary.standaloneChecks} checks; external ${summary.externalChecks} checks (run ${summary.runId})`,
  )
  return summary
}
