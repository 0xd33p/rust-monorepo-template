import { rm } from 'node:fs/promises'
import type { CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { outputTail } from '../command-runner'
import { errorMessage } from '../errors'
import {
  formatProjectResources,
  inspectProjectResources,
} from './docker-project'

export interface CleanupWorkspaceOptions {
  root: string
  projectName: string
  env: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  removeDir?: (path: string) => Promise<void>
  log?: (line: string) => void
}

export async function cleanupOnboardingWorkspace(
  options: CleanupWorkspaceOptions,
): Promise<void> {
  const errors: string[] = []
  const composeSpec: CommandSpec = {
    name: 'compose down',
    command: 'docker',
    args: [
      'compose',
      '-p',
      options.projectName,
      'down',
      '-v',
      '--remove-orphans',
    ],
    cwd: options.root,
    env: options.env,
  }

  try {
    const result = await options.runCommand(composeSpec)
    if (result.status !== 0) {
      errors.push(
        `docker compose down failed with code ${result.status}: ${outputTail(result)}`,
      )
    }
  } catch (error) {
    errors.push(`docker compose down failed: ${errorMessage(error)}`)
  }

  try {
    const leftovers = await inspectProjectResources(
      options.projectName,
      options.root,
      options.env,
      options.runCommand,
    )
    if (leftovers.length > 0) {
      errors.push(
        `Docker resources remain: ${formatProjectResources(options.projectName, leftovers)}`,
      )
    }
  } catch (error) {
    errors.push(errorMessage(error))
  }

  const removeDir =
    options.removeDir ??
    ((path: string) => rm(path, { recursive: true, force: true }))
  try {
    await removeDir(options.root)
  } catch (error) {
    errors.push(`Could not remove ${options.root}: ${errorMessage(error)}`)
  }

  options.log?.(
    `[benchmark] cleaned onboarding workspace ${options.root} (project ${options.projectName})`,
  )

  if (errors.length > 0) {
    throw new Error(`Benchmark cleanup failed:\n${errors.join('\n')}`)
  }
}
