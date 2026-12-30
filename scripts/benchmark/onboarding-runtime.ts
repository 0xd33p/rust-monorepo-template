import { requireSuccess, type CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { runCommand } from '../command-runner'
import { startDevAndWaitReady } from './onboarding-dev'
import { prepareOnboardingWorkspace } from './onboarding-copy'
import { measureOnboarding, type OnboardingDeps } from './onboarding'
import type { OnboardingResult } from './types'

export type RegisterCleanup = (
  cleanup: () => Promise<void> | void,
) => () => void

export function onboardingDependencies(
  repoRoot: string,
  processEnv: NodeJS.ProcessEnv,
  registerCleanup: RegisterCleanup,
  log: (line: string) => void,
): OnboardingDeps {
  return {
    prepare: () =>
      prepareOnboardingWorkspace(repoRoot, {
        processEnv,
        runCommand,
        registerCleanup,
        log,
      }),
    runSetup: async (workspace) => {
      const spec: CommandSpec = {
        name: 'setup',
        command: 'bun',
        args: ['run', 'setup'],
        cwd: workspace.root,
        env: workspace.env,
      }
      requireSuccess(spec, await runCommand(spec))
    },
    runMigrate: async (workspace) => {
      const spec: CommandSpec = {
        name: 'migrate',
        command: 'bun',
        args: ['run', 'db:migrate'],
        cwd: workspace.root,
        env: workspace.env,
      }
      requireSuccess(spec, await runCommand(spec))
    },
    startDev: (workspace) =>
      startDevAndWaitReady(workspace, {
        registerCleanup,
        log,
      }),
    now: () => performance.now(),
    log,
  }
}

export async function runOnboardingBenchmark(
  repoRoot: string,
  processEnv: NodeJS.ProcessEnv,
  registerCleanup: RegisterCleanup,
  log: (line: string) => void,
): Promise<OnboardingResult> {
  return measureOnboarding(
    onboardingDependencies(repoRoot, processEnv, registerCleanup, log),
  )
}
