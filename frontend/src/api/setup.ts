import { parseUser, type User } from './auth'
import { ApiError, apiFetch, isRecord, readApiError } from './client'

export interface SetupStatus {
  required: boolean
  token_configured: boolean
}

export interface SetupAdminInput {
  token: string
  email: string
  password: string
}

export async function fetchSetupStatus(): Promise<SetupStatus> {
  const response = await apiFetch('/api/setup/status')

  if (!response.ok) {
    throw await readApiError(response)
  }

  const body: unknown = await response.json()
  if (
    !isRecord(body) ||
    typeof body.required !== 'boolean' ||
    typeof body.token_configured !== 'boolean'
  ) {
    throw new ApiError(response.status, 'invalid_response')
  }

  return {
    required: body.required,
    token_configured: body.token_configured,
  }
}

export async function createFirstAdmin(input: SetupAdminInput): Promise<User> {
  const response = await apiFetch('/api/setup/admin', {
    method: 'POST',
    csrf: true,
    body: JSON.stringify({
      token: input.token,
      email: input.email,
      password: input.password,
    }),
  })

  if (!response.ok) {
    throw await readApiError(response)
  }

  return parseUser(await response.json(), response.status)
}
