import type { StackService } from '../types'
import type { ContainerState } from './parsers'

export type StackState = Record<StackService, ContainerState | null>

export type StackEvaluation =
  | { kind: 'ready'; summary: string }
  | { kind: 'pending'; summary: string }
  | { kind: 'failed'; reason: string; summary: string }

export function evaluateProductionStack(state: StackState): StackEvaluation {
  const parts: string[] = []
  const failures: string[] = []
  const record = (service: StackService, entry: ContainerState | null) => {
    if (!entry) {
      parts.push(`${service}=missing`)
      return
    }
    const display = entry.health
      ? `${entry.status}/${entry.health}`
      : `${entry.status}/${entry.exitCode}`
    parts.push(`${service}=${display}`)
    if (service === 'migrate') {
      if (
        (entry.status === 'exited' || entry.status === 'dead') &&
        entry.exitCode !== 0
      ) {
        failures.push(`migrate exited with code ${entry.exitCode}`)
      }
      if (entry.status === 'dead') {
        failures.push('migrate container is dead')
      }
      return
    }
    if (
      entry.health === 'unhealthy' ||
      entry.status === 'exited' ||
      entry.status === 'dead'
    ) {
      failures.push(`${service} is ${display}`)
    }
  }
  for (const service of ['postgres', 'migrate', 'backend', 'web'] as const) {
    record(service, state[service])
  }
  const migrate = state.migrate
  const summary = parts.join(' ')
  if (failures.length > 0) {
    return { kind: 'failed', reason: failures.join('; '), summary }
  }
  const ready =
    (['postgres', 'backend', 'web'] as const).every(
      (service) => state[service]?.health === 'healthy',
    ) &&
    migrate?.status === 'exited' &&
    migrate.exitCode === 0
  return ready ? { kind: 'ready', summary } : { kind: 'pending', summary }
}

export interface WaitForProductionStackOptions {
  readState: (service: StackService) => Promise<ContainerState | null>
  timeoutMs?: number
  pollMs?: number
  now: () => number
  sleep: (ms: number) => Promise<void>
}

const services: StackService[] = ['postgres', 'migrate', 'backend', 'web']

export async function waitForProductionStack(
  options: WaitForProductionStackOptions,
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 180_000
  const pollMs = options.pollMs ?? 1_000
  const deadline = options.now() + timeoutMs
  let lastSummary = ''
  while (true) {
    const entries = await Promise.all(
      services.map(async (service) => [service, await options.readState(service)] as const),
    )
    const state: StackState = {
      postgres: null,
      migrate: null,
      backend: null,
      web: null,
    }
    for (const [service, entry] of entries) {
      state[service] = entry
    }
    const evaluation = evaluateProductionStack(state)
    lastSummary = evaluation.summary
    if (evaluation.kind === 'ready') {
      return evaluation.summary
    }
    if (evaluation.kind === 'failed') {
      throw new Error(
        `Production stack is not healthy: ${evaluation.reason} (${evaluation.summary})`,
      )
    }
    if (options.now() >= deadline) {
      throw new Error(
        `Production stack did not become healthy within ${timeoutMs}ms (${lastSummary})`,
      )
    }
    await options.sleep(pollMs)
  }
}
