import {
  assertInnerLoopPrerequisites,
  measureInnerLoop,
} from './benchmark/inner-loop'
import { createCleanupRegistry } from './benchmark/cleanup'
import { benchmarkUsage, parseBenchmarkFlags } from './benchmark/flags'
import { formatBenchmark } from './benchmark/format'
import { collectMachineMetadata } from './benchmark/metadata'
import { runOnboardingBenchmark } from './benchmark/onboarding-runtime'
import {
  assertBenchmarkPortsFree,
  backendHost,
  backendPort,
} from './benchmark/ports'
import type { BenchmarkResult } from './benchmark/types'
import { runCommand } from './command-runner'
import { frontendHost, frontendPort } from './command-specs'
import { errorMessage } from './errors'
import { isPortInUse } from './ports'
import { repoRoot } from './repo'

function attachInterrupts(
  registry: ReturnType<typeof createCleanupRegistry>,
): void {
  let interrupted = false
  const onSignal = (signal: NodeJS.Signals) => {
    if (interrupted) {
      return
    }
    interrupted = true
    console.error(`[benchmark] received ${signal}; cleaning up...`)
    const code = signal === 'SIGINT' ? 130 : 143
    void registry.runAll().finally(() => process.exit(code))
  }
  process.once('SIGINT', () => onSignal('SIGINT'))
  process.once('SIGTERM', () => onSignal('SIGTERM'))
}

async function main(): Promise<number> {
  const flags = parseBenchmarkFlags(process.argv.slice(2))
  if (flags.help) {
    console.log(benchmarkUsage)
    return 0
  }
  const log = (line: string) => console.log(line)
  const sections = new Set(flags.sections)
  if (sections.has('inner-loop')) {
    assertInnerLoopPrerequisites(repoRoot)
  }
  if (sections.has('onboarding')) {
    await assertBenchmarkPortsFree(
      [
        { label: 'backend', host: backendHost, port: backendPort },
        { label: 'frontend', host: frontendHost, port: frontendPort },
      ],
      isPortInUse,
    )
  }

  const cleanupRegistry = createCleanupRegistry((error) =>
    console.error(`[benchmark] cleanup failed: ${errorMessage(error)}`),
  )
  attachInterrupts(cleanupRegistry)

  let innerLoop: BenchmarkResult['innerLoop'] = null
  let onboarding: BenchmarkResult['onboarding'] = null

  if (sections.has('inner-loop')) {
    log('[benchmark] measuring inner loop...')
    innerLoop = await measureInnerLoop({
      root: repoRoot,
      processEnv: process.env,
      runCommand,
      now: () => performance.now(),
      log,
    })
  }

  if (sections.has('onboarding')) {
    log('[benchmark] measuring onboarding on a temporary copy...')
    onboarding = await runOnboardingBenchmark(
      repoRoot,
      process.env,
      (cleanup) => cleanupRegistry.register(cleanup),
      log,
    )
  }

  const result: BenchmarkResult = {
    metadata: collectMachineMetadata(),
    innerLoop,
    onboarding,
  }
  console.log('')
  console.log(formatBenchmark(result))
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
}
