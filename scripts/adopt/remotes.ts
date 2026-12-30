import { resolve } from 'node:path'

function cleanPath(value: string): string {
  return value
    .replace(/\/+$/g, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/g, '')
}

function normalizeNetworkPath(value: string): string {
  return cleanPath(decodeURIComponent(value))
    .replace(/^\/+/, '')
    .toLowerCase()
}

export function normalizeRemoteUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed.includes('://')) {
    const scp = trimmed.match(/^(?:[^@/:]+@)?([^/:]+):(.+)$/)
    if (scp && !trimmed.startsWith('/') && !trimmed.startsWith('.')) {
      return `remote:${scp[1].toLowerCase()}/${normalizeNetworkPath(scp[2])}`
    }
    return `local:${resolve(cleanPath(trimmed))}`
  }
  try {
    const url = new URL(trimmed)
    if (url.protocol === 'file:') {
      return `local:${resolve(cleanPath(decodeURIComponent(url.pathname)))}`
    }
    return `remote:${url.hostname.toLowerCase()}/${normalizeNetworkPath(url.pathname)}`
  } catch {
    return `raw:${trimmed}`
  }
}

export function sameRemoteUrl(left: string, right: string): boolean {
  return normalizeRemoteUrl(left) === normalizeRemoteUrl(right)
}
