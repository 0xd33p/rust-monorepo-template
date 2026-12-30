import { allocateDistinctPorts, freePort } from '../../benchmark/ports'
import { isPortInUse, type PortTarget } from '../../ports'
import type { ProductionPorts } from '../types'

export const productionHost = '127.0.0.1'

export function allocateProductionPorts(
  allocate: () => Promise<number> = freePort,
): Promise<ProductionPorts> {
  return allocateDistinctPorts(2, allocate).then(([http, https]) => ({
    http,
    https,
  }))
}

export function productionPortTargets(
  ports: ProductionPorts,
): PortTarget[] {
  return [
    { label: 'HTTP', host: productionHost, port: ports.http },
    { label: 'HTTPS', host: productionHost, port: ports.https },
  ]
}

export async function assertProductionPortsFree(
  targets: PortTarget[],
  check: (host: string, port: number) => Promise<boolean> = isPortInUse,
): Promise<void> {
  for (const target of targets) {
    if (await check(target.host, target.port)) {
      throw new Error(
        `${target.label} port ${target.host}:${target.port} is already in use. Stop the process listening on that port and rerun bun run production.`,
      )
    }
  }
}

export interface WaitForPortsOptions {
  check?: (host: string, port: number) => Promise<boolean>
  timeoutMs?: number
  pollMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

export async function waitForProductionPortsFree(
  targets: PortTarget[],
  options: WaitForPortsOptions = {},
): Promise<void> {
  const check = options.check ?? isPortInUse
  const timeoutMs = options.timeoutMs ?? 10_000
  const pollMs = options.pollMs ?? 100
  const now = options.now ?? (() => Date.now())
  const sleep = options.sleep ?? defaultSleep
  const deadline = now() + timeoutMs
  while (true) {
    const busy: PortTarget[] = []
    for (const target of targets) {
      if (await check(target.host, target.port)) {
        busy.push(target)
      }
    }
    if (busy.length === 0) {
      return
    }
    if (now() >= deadline) {
      throw new Error(
        `Ports still in use after production stack cleanup: ${busy.map((target) => `${target.label} ${target.host}:${target.port}`).join(', ')}`,
      )
    }
    await sleep(pollMs)
  }
}
