import type { StackService } from '../types'

export function parseSingleContainerId(
  output: string,
  service: StackService,
): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length !== 1) {
    throw new Error(
      `Expected exactly one ${service} container, found ${lines.length}.`,
    )
  }
  return lines[0]
}

export interface ContainerState {
  status: string
  exitCode: number
  health: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseContainerState(raw: string): ContainerState {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error('Unexpected container state output.')
  }
  if (
    !isRecord(value) ||
    typeof value.Status !== 'string' ||
    typeof value.ExitCode !== 'number' ||
    !Number.isInteger(value.ExitCode)
  ) {
    throw new Error('Unexpected container state output.')
  }
  let health: string | null = null
  if (value.Health !== undefined) {
    if (!isRecord(value.Health) || typeof value.Health.Status !== 'string') {
      throw new Error('Unexpected container state output.')
    }
    health = value.Health.Status
  }
  return { status: value.Status, exitCode: value.ExitCode, health }
}

export interface PublishedPort {
  containerPort: string
  hostIp: string
  hostPort: string
}

export function parsePublishedPorts(raw: string): PublishedPort[] {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error('Unexpected published ports output.')
  }
  if (value === null) {
    return []
  }
  if (!isRecord(value)) {
    throw new Error('Unexpected published ports output.')
  }
  const ports: PublishedPort[] = []
  for (const [containerPort, bindings] of Object.entries(value)) {
    if (!Array.isArray(bindings)) {
      throw new Error('Unexpected published ports output.')
    }
    for (const binding of bindings) {
      if (
        !isRecord(binding) ||
        typeof binding.HostIp !== 'string' ||
        typeof binding.HostPort !== 'string'
      ) {
        throw new Error('Unexpected published ports output.')
      }
      ports.push({
        containerPort,
        hostIp: binding.HostIp,
        hostPort: binding.HostPort,
      })
    }
  }
  return ports
}

export interface ContainerNetwork {
  name: string
  ipAddress: string
}

export function parseContainerNetworks(raw: string): ContainerNetwork[] {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Error('Unexpected container network output.')
  }
  if (!isRecord(value)) {
    throw new Error('Unexpected container network output.')
  }
  return Object.entries(value).map(([name, network]) => {
    if (!isRecord(network) || typeof network.IPAddress !== 'string') {
      throw new Error('Unexpected container network output.')
    }
    return { name, ipAddress: network.IPAddress }
  })
}
