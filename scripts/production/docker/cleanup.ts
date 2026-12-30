import { rm } from 'node:fs/promises'
import { outputTail, type CommandResult } from '../../command-runner'
import {
  commandLine,
  type CommandSpec,
} from '../../command-specs'
import {
  formatProjectResources,
  inspectProjectResources,
} from '../../benchmark/docker-project'
import { errorMessage } from '../../errors'
import { composeDownSpec } from '../setup/compose'
import type { StackTarget } from '../types'
import {
  removeContainersSpec,
  removeNetworkSpec,
  smokeLabelListSpecs,
  type LabelValue,
} from './peer-commands'

export interface ProductionCleanupOptions {
  root: string
  env: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  stacks: StackTarget[]
  helperContainers?: string[]
  networks?: string[]
  smokeLabel?: LabelValue
  tempDir?: string
  removeDir?: (path: string) => Promise<void>
  log?: (line: string) => void
}

function isMissingResource(result: CommandResult): boolean {
  const text = `${result.stdout}\n${result.stderr}`.toLowerCase()
  return (
    text.includes('no such container') ||
    text.includes('no such network') ||
    text.includes('not found')
  )
}

export async function cleanupProductionRun(
  options: ProductionCleanupOptions,
): Promise<void> {
  const errors: string[] = []
  const run = async (spec: CommandSpec, ignoreMissing: boolean): Promise<void> => {
    try {
      const result = await options.runCommand(spec)
      if (result.status === 0 || (ignoreMissing && isMissingResource(result))) {
        return
      }
      errors.push(
        `${commandLine(spec)} failed with code ${result.status}: ${outputTail(result)}`,
      )
    } catch (error) {
      errors.push(`${commandLine(spec)} failed: ${errorMessage(error)}`)
    }
  }

  const helperContainers = options.helperContainers ?? []
  const networks = options.networks ?? []
  if (helperContainers.length > 0) {
    await run(
      removeContainersSpec({
        names: helperContainers,
        root: options.root,
        env: options.env,
      }),
      true,
    )
  }

  for (const stack of [...options.stacks].reverse()) {
    await run(
      composeDownSpec({
        root: options.root,
        projectName: stack.projectName,
        envFile: stack.envFile,
        mode: stack.mode,
        env: options.env,
      }),
      false,
    )
  }

  for (const network of networks) {
    await run(
      removeNetworkSpec({ name: network, root: options.root, env: options.env }),
      true,
    )
  }

  for (const stack of options.stacks) {
    try {
      const leftovers = await inspectProjectResources(
        stack.projectName,
        options.root,
        options.env,
        options.runCommand,
      )
      if (leftovers.length > 0) {
        errors.push(
          `Docker resources remain: ${formatProjectResources(stack.projectName, leftovers)}`,
        )
      }
    } catch (error) {
      errors.push(errorMessage(error))
    }
  }

  if (options.smokeLabel) {
    for (const spec of smokeLabelListSpecs({
      label: options.smokeLabel,
      root: options.root,
      env: options.env,
    })) {
      try {
        const result = await options.runCommand(spec)
        if (result.status !== 0) {
          errors.push(
            `${commandLine(spec)} failed with code ${result.status}: ${outputTail(result)}`,
          )
          continue
        }
        const ids = result.stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
        if (ids.length > 0) {
          const kind = spec.name.includes('networks')
            ? 'Smoke networks remain'
            : 'Smoke containers remain'
          errors.push(`${kind}: ${ids.join(', ')}`)
        }
      } catch (error) {
        errors.push(`${commandLine(spec)} failed: ${errorMessage(error)}`)
      }
    }
  }

  if (options.tempDir) {
    const removeDir =
      options.removeDir ??
      ((path: string) => rm(path, { recursive: true, force: true }))
    try {
      await removeDir(options.tempDir)
    } catch (error) {
      errors.push(
        `Could not remove ${options.tempDir}: ${errorMessage(error)}`,
      )
    }
  }

  options.log?.(
    `[production] cleaned ${options.stacks.map((stack) => stack.projectName).join(', ') || 'production smoke resources'}`,
  )
  if (errors.length > 0) {
    throw new Error(`Production cleanup failed:\n${errors.join('\n')}`)
  }
}
