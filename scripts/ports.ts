import { createConnection } from 'node:net'

export interface ListenAddress {
  host: string
  port: number
}

export interface PortTarget {
  label: string
  host: string
  port: number
}

export function parseListenAddress(value: string): ListenAddress | null {
  const trimmed = value.trim()
  const separator = trimmed.lastIndexOf(':')
  if (separator === -1) {
    return null
  }
  const host = trimmed.slice(0, separator).replace(/^\[|\]$/g, '')
  const port = Number(trimmed.slice(separator + 1))
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) {
    return null
  }
  return { host, port }
}

export function isPortInUse(
  host: string,
  port: number,
  timeoutMs = 500,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port })
    let settled = false
    const finish = (inUse: boolean) => {
      if (settled) {
        return
      }
      settled = true
      socket.removeAllListeners()
      socket.destroy()
      resolve(inUse)
    }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

export async function assertPortsFree(
  targets: PortTarget[],
  check: (host: string, port: number) => Promise<boolean> = isPortInUse,
): Promise<void> {
  for (const target of targets) {
    if (await check(target.host, target.port)) {
      throw new Error(
        `${target.label} port ${target.host}:${target.port} is already in use. Stop the process listening on that port and rerun bun run dev.`,
      )
    }
  }
}
