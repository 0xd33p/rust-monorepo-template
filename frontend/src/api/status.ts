export type CheckResult =
  | { state: 'ok' }
  | { state: 'unavailable'; status: number; code: string | null }
  | { state: 'error' }

export interface SystemStatus {
  health: CheckResult
  readiness: CheckResult
}

async function readErrorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'object' &&
      body.error !== null &&
      'code' in body.error &&
      typeof body.error.code === 'string'
    ) {
      return body.error.code
    }
  } catch {
    return null
  }
  return null
}

async function check(path: string): Promise<CheckResult> {
  try {
    const response = await fetch(path, {
      headers: { Accept: 'application/json' },
    })

    if (!response.ok) {
      return {
        state: 'unavailable',
        status: response.status,
        code: await readErrorCode(response),
      }
    }

    const body: unknown = await response.json()
    if (
      typeof body === 'object' &&
      body !== null &&
      'status' in body &&
      body.status === 'ok'
    ) {
      return { state: 'ok' }
    }
    return { state: 'error' }
  } catch {
    return { state: 'error' }
  }
}

export async function fetchSystemStatus(): Promise<SystemStatus> {
  const [health, readiness] = await Promise.all([
    check('/api/health'),
    check('/api/ready'),
  ])
  return { health, readiness }
}
