import { fetchCurrentUser, parseUserSummary, type User } from './auth'
import { ApiError, apiFetch, isRecord, readApiError } from './client'

export interface SetupStatus {
  required: boolean
}

export interface SetupAdminInput {
  email: string
  password: string
}

export async function fetchSetupStatus(): Promise<SetupStatus> {
  const response = await apiFetch('/api/setup/status')

  if (!response.ok) {
    throw await readApiError(response)
  }

  const body: unknown = await response.json()
  if (!isRecord(body) || typeof body.required !== 'boolean') {
    throw new ApiError(response.status, 'invalid_response')
  }

  return {
    required: body.required,
  }
}

export async function createFirstAdmin(input: SetupAdminInput): Promise<User> {
  const response = await apiFetch('/api/setup/admin', {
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

  return resolveCurrentUser(response)
}

async function resolveCurrentUser(response: Response): Promise<User> {
  const body: unknown = await response.json()
  parseUserSummary(body, response.status)
  const user = await fetchCurrentUser()
  if (user === null) {
    throw new ApiError(response.status, 'unauthorized')
  }
  return user
}
