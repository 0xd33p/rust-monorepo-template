import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { requireSuccess, type CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { checkSteps } from '../check/specs'
import { errorMessage } from '../errors'
import { repoPaths } from '../repo'
import { formatDuration } from './format'
import type { InnerLoopResult, StageTiming } from './types'

export interface InnerLoopOptions {
  root: string
  processEnv: NodeJS.ProcessEnv
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  now: () => number
  warmup?: boolean
  log?: (line: string) => void
}

export function checkFastSpec(
  root: string,
  processEnv: NodeJS.ProcessEnv,
): CommandSpec {
  return {
    name: 'check:fast',
    command: 'bun',
    args: ['run', 'check:fast'],
    cwd: root,
    env: processEnv,
  }
}

export function assertInnerLoopPrerequisites(root: string): void {
  const paths = repoPaths(root)
  if (!existsSync(paths.envFile)) {
    throw new Error(
      'backend/.env is missing. Run bun run setup before bun run benchmark.',
    )
  }
  if (!existsSync(join(paths.frontendDir, 'node_modules'))) {
    throw new Error(
      'Frontend dependencies are missing. Run bun run setup before bun run benchmark.',
    )
  }
}

export async function measureInnerLoop(
  options: InnerLoopOptions,
): Promise<InnerLoopResult> {
  const log = options.log ?? (() => undefined)
  const spec = checkFastSpec(options.root, options.processEnv)
  let warmupMs: number | null = null
  if (options.warmup ?? true) {
    log('[benchmark] warming up bun run check:fast...')
    const start = options.now()
    requireSuccess(spec, await options.runCommand(spec))
    warmupMs = options.now() - start
    log(`[benchmark] warm-up bun run check:fast: ${formatDuration(warmupMs)}`)
  }

  log('[benchmark] timing bun run check:fast...')
  const totalStart = options.now()
  requireSuccess(spec, await options.runCommand(spec))
  const totalMs = options.now() - totalStart
  log(`[benchmark] bun run check:fast: ${formatDuration(totalMs)}`)

  const steps: StageTiming[] = []
  for (const step of checkSteps('fast', options.root, options.processEnv)) {
    if (step.kind !== 'command') {
      continue
    }
    log(`[benchmark] timing ${step.name}...`)
    const start = options.now()
    try {
      requireSuccess(step.spec, await options.runCommand(step.spec))
    } catch (error) {
      throw new Error(
        `Inner-loop step "${step.name}" failed:\n${errorMessage(error)}`,
        { cause: error },
      )
    }
    steps.push({ name: step.name, ms: options.now() - start })
  }

  const frontend = steps.find((step) => step.name === 'frontend unit tests')
  if (!frontend) {
    throw new Error(
      'Fast check plan is missing the "frontend unit tests" step.',
    )
  }
  return {
    warmupMs,
    totalMs,
    steps,
    frontendUnitTestsMs: frontend.ms,
  }
}
