import { createServer } from 'node:net'
import { frontendHost, frontendPort } from '../command-specs'
import type { OnboardingPorts } from './types'

export const backendHost = '127.0.0.1'
export const backendPort = 3000

export interface BenchmarkPortTarget {
  label: string
  host: string
  port: number
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Could not read the allocated free port.'))
        return
      }
      const { port } = address
      server.close((error) => (error ? reject(error) : resolve(port)))
    })
  })
}

export async function allocateDistinctPorts(
  count: number,
  allocate: () => Promise<number>,
  reserved: number[] = [],
  maxAttempts = count * 20,
): Promise<number[]> {
  const used = new Set(reserved)
  const ports: number[] = []
  for (let attempt = 0; ports.length < count && attempt < maxAttempts; attempt += 1) {
    const port = await allocate()
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(`Allocated an invalid port: ${port}`)
    }
    if (used.has(port)) {
      continue
    }
    used.add(port)
    ports.push(port)
  }
  if (ports.length < count) {
    throw new Error(`Could not allocate ${count} distinct free ports.`)
  }
  return ports
}

export async function allocateOnboardingPorts(): Promise<OnboardingPorts> {
  const [postgres, mailpitSmtp, mailpitHttp] = await allocateDistinctPorts(
    3,
    freePort,
    [backendPort, frontendPort],
  )
  return {
    backend: backendPort,
    frontend: frontendPort,
    postgres,
    mailpitSmtp,
    mailpitHttp,
  }
}

export function onboardingPortTargets(
  ports: OnboardingPorts,
): BenchmarkPortTarget[] {
  return [
    { label: 'backend', host: backendHost, port: ports.backend },
    { label: 'frontend', host: frontendHost, port: ports.frontend },
    { label: 'postgres', host: backendHost, port: ports.postgres },
    { label: 'mailpit smtp', host: backendHost, port: ports.mailpitSmtp },
    { label: 'mailpit http', host: backendHost, port: ports.mailpitHttp },
  ]
}

export async function assertBenchmarkPortsFree(
  targets: BenchmarkPortTarget[],
  check: (host: string, port: number) => Promise<boolean>,
): Promise<void> {
  for (const target of targets) {
    if (await check(target.host, target.port)) {
      throw new Error(
        `${target.label} port ${target.host}:${target.port} is already in use. Stop the process listening on that port and rerun bun run benchmark.`,
      )
    }
  }
}
