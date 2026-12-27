import { ApiError, apiFetch, readApiError } from './client'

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

export function parseUser(body: unknown, status: number): User {
  if (
    typeof body === 'object' &&
    body !== null &&
    'id' in body &&
    typeof body.id === 'string' &&
    'email' in body &&
    typeof body.email === 'string' &&
    'created_at' in body &&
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
