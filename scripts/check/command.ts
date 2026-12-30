import {
  requireSuccess,
  type CommandResult,
} from '../command-runner'
import { commandLine, type CommandSpec } from '../command-specs'
import { errorMessage } from '../errors'
import { runDatabaseTask } from '../sqlx'
import type { Probe } from '../tools'
import { checkSteps, type CheckMode, type CheckStep } from './specs'

export interface CheckCommandOptions {
  mode: CheckMode
  root: string
  processEnv: NodeJS.ProcessEnv
  envContent: string | null
  probeSqlx: () => Probe
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  log?: (line: string) => void
}

async function runStep(
  step: CheckStep,
  options: CheckCommandOptions,
): Promise<void> {
  if (step.kind === 'sqlx-check') {
    await runDatabaseTask('check', {
      root: options.root,
      processEnv: options.processEnv,
      envContent: options.envContent,
      probeSqlx: options.probeSqlx,
      runCommand: options.runCommand,
      onCommand: (spec) => options.log?.(`> ${commandLine(spec)}`),
    })
    return
  }
  options.log?.(`> ${commandLine(step.spec)}`)
  requireSuccess(step.spec, await options.runCommand(step.spec))
}

export async function runChecks(options: CheckCommandOptions): Promise<void> {
  const steps = checkSteps(options.mode, options.root, options.processEnv)
  for (const step of steps) {
    options.log?.(`[check] ${step.name}...`)
    try {
      await runStep(step, options)
    } catch (error) {
      throw new Error(
        `Check step "${step.name}" failed:\n${errorMessage(error)}`,
        { cause: error },
      )
    }
    options.log?.(`[check] ${step.name}: passed`)
  }
}
