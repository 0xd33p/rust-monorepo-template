export interface User {
  id: string
  email: string
  created_at: string
}

export interface RegisterInput {
  email: string
  password: string
}

export type LoginInput = RegisterInput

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

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: string
  csrf?: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseUser(body: unknown, status: number): User {
  if (
    isRecord(body) &&
    typeof body.id === 'string' &&
    typeof body.email === 'string' &&
    typeof body.created_at === 'string'
  ) {
    return {
      id: body.id,
      email: body.email,
      created_at: body.created_at,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

async function readApiError(response: Response): Promise<ApiError> {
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

async function apiFetch(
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
    })
  } catch {
    throw new ApiError(0, 'network_error')
  }
}

export async function fetchCurrentUser(): Promise<User | null> {
  const response = await apiFetch('/api/auth/me')

  if (response.status === 401) {
    return null
  }
  if (!response.ok) {
    throw await readApiError(response)
  }

  return parseUser(await response.json(), response.status)
}

async function submitCredentials(
  path: string,
  input: RegisterInput,
): Promise<User> {
  const response = await apiFetch(path, {
    method: 'POST',
    csrf: true,
    body: JSON.stringify({
      email: input.email,
      password: input.password,
    }),
  })

  if (!response.ok) {
    throw await readApiError(response)
  }

  return parseUser(await response.json(), response.status)
}

export function register(input: RegisterInput): Promise<User> {
  return submitCredentials('/api/auth/register', input)
}

export function login(input: LoginInput): Promise<User> {
  return submitCredentials('/api/auth/login', input)
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'unauthorized'
}

export async function logout(): Promise<void> {
  const response = await apiFetch('/api/auth/logout', {
    method: 'POST',
    csrf: true,
  })

  if (response.status === 204) {
    return
  }
  if (!response.ok) {
    throw await readApiError(response)
  }
}
