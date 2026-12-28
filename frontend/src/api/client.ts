export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly field?: string

  constructor(status: number, code: string, field?: string) {
    super(code)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.field = field
  }
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: string
  csrf?: boolean
  signal?: AbortSignal
}

export async function apiFetch(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (options.csrf) {
    headers['X-CSRF'] = '1'
  }

  try {
    return await fetch(path, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers,
      body: options.body,
      signal: options.signal,
    })
  } catch {
    throw new ApiError(0, 'network_error')
  }
}

export async function readApiError(response: Response): Promise<ApiError> {
  let code = 'unknown_error'
  let field: string | undefined

  try {
    const body: unknown = await response.json()
    if (isRecord(body) && isRecord(body.error)) {
      if (typeof body.error.code === 'string') {
        code = body.error.code
      }
      if (typeof body.error.field === 'string') {
        field = body.error.field
      }
    }
  } catch {
    return new ApiError(response.status, code)
  }

  return new ApiError(response.status, code, field)
}
