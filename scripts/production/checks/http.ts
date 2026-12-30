import { request as httpRequestRaw } from 'node:http'
import { request as httpsRequestRaw } from 'node:https'
import type { HttpResponse } from '../types'

export interface HttpRequestOptions {
  method?: string
  headers?: Record<string, string>
  insecure?: boolean
  timeoutMs?: number
}

export function httpRequest(
  url: string,
  options: HttpRequestOptions = {},
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(url)
    const requester =
      target.protocol === 'https:' ? httpsRequestRaw : httpRequestRaw
    const request = requester(
      target,
      {
        method: options.method ?? 'GET',
        headers: options.headers,
        rejectUnauthorized: options.insecure ? false : undefined,
      },
      (response) => {
        const chunks: Buffer[] = []
        let size = 0
        response.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > 2_000_000) {
            response.destroy(new Error('response body too large'))
            return
          }
          chunks.push(chunk)
        })
        response.on('end', () => {
          const headers: Record<string, string> = {}
          for (const [key, value] of Object.entries(response.headers)) {
            if (Array.isArray(value)) {
              headers[key.toLowerCase()] = value.join(', ')
            } else if (value !== undefined) {
              headers[key.toLowerCase()] = value
            }
          }
          resolve({
            status: response.statusCode ?? 0,
            headers,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        })
        response.on('error', (error) => reject(error))
      },
    )
    request.setTimeout(options.timeoutMs ?? 10_000, () => {
      request.destroy(new Error(`request timed out: ${url}`))
    })
    request.on('error', (error) => {
      reject(new Error(`request failed for ${url}: ${error.message}`))
    })
    request.end()
  })
}

export function extractAssetPaths(html: string): string[] {
  const paths = new Set<string>()
  for (const match of html.matchAll(
    /\b(?:src|href)="(\/assets\/[^"?#]+)"/g,
  )) {
    paths.add(match[1])
  }
  return [...paths]
}

export function parseCurlResponse(raw: string): HttpResponse {
  const normalized = raw.replace(/\r\n/g, '\n')
  const splitIndex = normalized.indexOf('\n\n')
  const head =
    splitIndex === -1 ? normalized : normalized.slice(0, splitIndex)
  const body = splitIndex === -1 ? '' : normalized.slice(splitIndex + 2)
  const lines = head.split('\n')
  const statusMatch = /^HTTP\/\S+\s+(\d{3})/.exec(lines[0] ?? '')
  if (!statusMatch) {
    throw new Error(`Unexpected curl response: ${lines[0] ?? raw}`)
  }
  const headers: Record<string, string> = {}
  for (const line of lines.slice(1)) {
    if (line.length === 0) {
      continue
    }
    const separator = line.indexOf(':')
    if (separator <= 0) {
      continue
    }
    const name = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()
    headers[name] = headers[name] ? `${headers[name]}, ${value}` : value
  }
  return {
    status: Number(statusMatch[1]),
    headers,
    body,
  }
}
