import { ApiError, apiFetch, isRecord, readApiError } from './client'

export interface PermissionEntry {
  code: string
  description: string
}

export interface Role {
  id: string
  key: string | null
  name: string
  permissions: string[]
  created_at: string
}

export interface SaveRoleInput {
  name: string
  permissions: string[]
}

export interface AdminUser {
  id: string
  email: string
  created_at: string
  role_ids: string[]
  is_owner: boolean
}

function parsePermission(body: unknown, status: number): PermissionEntry {
  if (
    isRecord(body) &&
    typeof body.code === 'string' &&
    typeof body.description === 'string'
  ) {
    return { code: body.code, description: body.description }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseRole(body: unknown, status: number): Role {
  if (
    isRecord(body) &&
    typeof body.id === 'string' &&
    (typeof body.key === 'string' || body.key === null) &&
    typeof body.name === 'string' &&
    Array.isArray(body.permissions) &&
    body.permissions.every((permission) => typeof permission === 'string') &&
    typeof body.created_at === 'string'
  ) {
    return {
      id: body.id,
      key: body.key,
      name: body.name,
      permissions: body.permissions,
      created_at: body.created_at,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

function parseUser(body: unknown, status: number): AdminUser {
  if (
    isRecord(body) &&
    typeof body.id === 'string' &&
    typeof body.email === 'string' &&
    typeof body.created_at === 'string' &&
    Array.isArray(body.role_ids) &&
    body.role_ids.every((roleId) => typeof roleId === 'string') &&
    typeof body.is_owner === 'boolean'
  ) {
    return {
      id: body.id,
      email: body.email,
      created_at: body.created_at,
      role_ids: body.role_ids,
      is_owner: body.is_owner,
    }
  }
  throw new ApiError(status, 'invalid_response')
}

async function readArray(response: Response): Promise<unknown[]> {
  const body: unknown = await response.json()
  if (!Array.isArray(body)) {
    throw new ApiError(response.status, 'invalid_response')
  }
  return body
}

export async function fetchPermissions(): Promise<PermissionEntry[]> {
  const response = await apiFetch('/api/permissions')
  if (!response.ok) {
    throw await readApiError(response)
  }
  const items = await readArray(response)
  return items.map((item) => parsePermission(item, response.status))
}

export async function fetchRoles(): Promise<Role[]> {
  const response = await apiFetch('/api/roles')
  if (!response.ok) {
    throw await readApiError(response)
  }
  const items = await readArray(response)
  return items.map((item) => parseRole(item, response.status))
}

async function saveRole(
  path: string,
  method: 'POST' | 'PUT',
  input: SaveRoleInput,
): Promise<Role> {
  const response = await apiFetch(path, {
    method,
    csrf: true,
    body: JSON.stringify(input),
  })
  if (!response.ok) {
    throw await readApiError(response)
  }
  return parseRole(await response.json(), response.status)
}

export function createRole(input: SaveRoleInput): Promise<Role> {
  return saveRole('/api/roles', 'POST', input)
}

export function updateRole(id: string, input: SaveRoleInput): Promise<Role> {
  return saveRole(`/api/roles/${encodeURIComponent(id)}`, 'PUT', input)
}

export async function deleteRole(id: string): Promise<void> {
  const response = await apiFetch(`/api/roles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    csrf: true,
  })
  if (response.status === 204) {
    return
  }
  if (!response.ok) {
    throw await readApiError(response)
  }
}

export async function searchUsers(email: string): Promise<AdminUser[]> {
  const query = new URLSearchParams({ email }).toString()
  const response = await apiFetch(`/api/users?${query}`)
  if (!response.ok) {
    throw await readApiError(response)
  }
  const items = await readArray(response)
  return items.map((item) => parseUser(item, response.status))
}

export async function replaceUserRoles(
  userId: string,
  roleIds: string[],
): Promise<AdminUser> {
  const response = await apiFetch(
    `/api/users/${encodeURIComponent(userId)}/roles`,
    {
      method: 'PUT',
      csrf: true,
      body: JSON.stringify({ role_ids: roleIds }),
    },
  )
  if (!response.ok) {
    throw await readApiError(response)
  }
  return parseUser(await response.json(), response.status)
}
