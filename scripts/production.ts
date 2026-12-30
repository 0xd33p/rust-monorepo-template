import { createCleanupRegistry } from './benchmark/cleanup'
import { errorMessage } from './errors'
import { parseProductionFlags, productionUsage } from './production/flags'
import { runProductionSmoke } from './production/run'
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
    console.error(`[production] received ${signal}; cleaning up...`)
    const code = signal === 'SIGINT' ? 130 : 143
    void registry.runAll().finally(() => process.exit(code))
  }
  process.once('SIGINT', () => onSignal('SIGINT'))
  process.once('SIGTERM', () => onSignal('SIGTERM'))
}

async function main(): Promise<number> {
  const flags = parseProductionFlags(process.argv.slice(2))
  if (flags.help) {
    console.log(productionUsage)
    return 0
  }
  const cleanupRegistry = createCleanupRegistry((error) =>
    console.error(`[production] cleanup failed: ${errorMessage(error)}`),
  )
  attachInterrupts(cleanupRegistry)
  await runProductionSmoke({
    root: repoRoot,
    processEnv: process.env,
    registerCleanup: (cleanup) => cleanupRegistry.register(cleanup),
    log: (line) => console.log(line),
  })
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(`[production] FAILED: ${errorMessage(error)}`)
  process.exitCode = 1
}
