import { parseUser, type LoginInput, type User } from './auth'
import { apiFetch, readApiError } from './client'

export async function fetchAdminSession(): Promise<User | null> {
  const response = await apiFetch('/api/admin/session')
  if (response.status === 401) {
    return null
  }
  if (!response.ok) {
    throw await readApiError(response)
  }
  return parseUser(await response.json(), response.status)
}

export async function loginAdmin(input: LoginInput): Promise<User> {
  const response = await apiFetch('/api/admin/session', {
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

export async function clearAdminSession(): Promise<void> {
  const response = await apiFetch('/api/admin/session', {
    method: 'DELETE',
    csrf: true,
  })
  if (response.status === 204) {
    return
  }
  throw await readApiError(response)
}
