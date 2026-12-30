import { errorMessage } from '../errors'
import { formatDuration } from './format'
import type {
  DevSession,
  OnboardingResult,
  OnboardingWorkspace,
} from './types'

export const onboardingConditions = [
  'fresh temporary copy of HEAD (git archive; no node_modules or backend/target)',
  'warm machine caches: Bun install cache, Cargo registry, and local Docker images',
  'fresh PostgreSQL volume; temporary Compose project on allocated free ports',
  'fresh database requires bun run db:migrate before bun run dev because SQLX_OFFLINE=false compiles checked queries against the live database',
]

export interface OnboardingDeps {
  prepare: () => Promise<OnboardingWorkspace>
  runSetup: (workspace: OnboardingWorkspace) => Promise<void>
  runMigrate: (workspace: OnboardingWorkspace) => Promise<void>
  startDev: (workspace: OnboardingWorkspace) => Promise<DevSession>
  now: () => number
  log?: (line: string) => void
}

export async function measureOnboarding(
  deps: OnboardingDeps,
): Promise<OnboardingResult> {
  const log = deps.log ?? (() => undefined)
  let workspace: OnboardingWorkspace | null = null
  let dev: DevSession | null = null
  let failure: unknown
  let result: OnboardingResult | null = null

  try {
    workspace = await deps.prepare()
    log(`[benchmark] onboarding setup in ${workspace.root}...`)
    const totalStart = deps.now()
    await deps.runSetup(workspace)
    const setupEnd = deps.now()
    const setupMs = setupEnd - totalStart
    log(`[benchmark] onboarding setup: ${formatDuration(setupMs)}`)

    log('[benchmark] applying database migrations with bun run db:migrate...')
    await deps.runMigrate(workspace)
    const migrateEnd = deps.now()
    const migrateMs = migrateEnd - setupEnd
    log(`[benchmark] onboarding migrate: ${formatDuration(migrateMs)}`)

    log('[benchmark] starting bun run dev and waiting for readiness...')
    dev = await deps.startDev(workspace)
    const devEnd = deps.now()
    const devReadyMs = devEnd - migrateEnd
    const totalMs = devEnd - totalStart
    log(
      `[benchmark] dev readiness: ${formatDuration(devReadyMs)}; setup to running product: ${formatDuration(totalMs)}`,
    )
    result = {
      setupMs,
      migrateMs,
      devReadyMs,
      totalMs,
      ports: workspace.ports,
      conditions: [...onboardingConditions],
    }
  } catch (error) {
    failure = error
    throw error
  } finally {
    const cleanupErrors: unknown[] = []
    if (dev) {
      try {
        await dev.stop()
      } catch (error) {
        cleanupErrors.push(error)
      }
    }
    if (workspace) {
      try {
        await workspace.cleanup()
      } catch (error) {
        cleanupErrors.push(error)
      }
    }
    if (cleanupErrors.length > 0) {
      const detail = cleanupErrors.map(errorMessage).join('; ')
      if (failure === undefined) {
        throw new Error(`Onboarding cleanup failed: ${detail}`, {
          cause: cleanupErrors[0],
        })
      }
      log(`[benchmark] cleanup error: ${detail}`)
    }
  }

  if (!result) {
    throw new Error('Onboarding measurement produced no result.')
  }
  return result
}
