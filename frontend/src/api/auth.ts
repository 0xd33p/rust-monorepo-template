import { ApiError, apiFetch, isRecord, readApiError } from './client'

export interface User {
  id: string
  email: string
  created_at: string
  permissions: string[]
}

export interface RegisterInput {
  email: string
  password: string
}

export type LoginInput = RegisterInput

export interface ForgotPasswordInput {
  email: string
}

export interface ResetPasswordInput {
  token: string
  new_password: string
}

export function parseUserSummary(body: unknown, status: number): User {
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
      permissions: [],
    }
  }
  throw new ApiError(status, 'invalid_response')
}

export function parseUser(body: unknown, status: number): User {
  const user = parseUserSummary(body, status)
  if (
    !isRecord(body) ||
    !Array.isArray(body.permissions) ||
    !body.permissions.every((permission) => typeof permission === 'string')
  ) {
    throw new ApiError(status, 'invalid_response')
  }
  return { ...user, permissions: body.permissions }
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

async function currentUserAfterAuth(response: Response): Promise<User> {
  parseUserSummary(await response.json(), response.status)
  const user = await fetchCurrentUser()
  if (user === null) {
    throw new ApiError(response.status, 'unauthorized')
  }
  return user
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

  return currentUserAfterAuth(response)
}

export function register(input: RegisterInput): Promise<User> {
  return submitCredentials('/api/auth/register', input)
}

export function login(input: LoginInput): Promise<User> {
  return submitCredentials('/api/auth/login', input)
}

export async function forgotPassword(input: ForgotPasswordInput): Promise<void> {
  const response = await apiFetch('/api/auth/password/forgot', {
    method: 'POST',
    csrf: true,
    body: JSON.stringify({ email: input.email }),
  })

  if (response.status === 204) {
    return
  }
  if (!response.ok) {
    throw await readApiError(response)
  }
}

export async function resetPassword(
  input: ResetPasswordInput,
): Promise<void> {
  const response = await apiFetch('/api/auth/password/reset', {
    method: 'POST',
    csrf: true,
    body: JSON.stringify({
      token: input.token,
      new_password: input.new_password,
    }),
  })

  if (response.status === 204) {
    return
  }
  if (!response.ok) {
    throw await readApiError(response)
  }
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
