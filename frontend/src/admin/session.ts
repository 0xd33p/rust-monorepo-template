import {
  fetchAdminSession,
  loginAdmin,
} from '../api/adminSession'
import {
  fetchPermissions,
  fetchRoles,
  type PermissionEntry,
  type Role,
} from '../api/admin'
import type { LoginInput, User } from '../api/auth'
import { ApiError, isUnauthorized } from '../api/client'
import { SESSION_EXPIRED_MESSAGE } from '../api/messages'
import { fetchSetupStatus } from '../api/setup'
import { adminLoginErrorMessage } from './messages'

export const ADMIN_FORBIDDEN_MESSAGE =
  'Tài khoản này không có quyền truy cập khu vực quản trị.'

export type AdminState =
  | { status: 'setup' }
  | { status: 'signed_out'; notice?: string }
  | {
      status: 'signed_in'
      user: User
      permissions: PermissionEntry[]
      roles: Role[]
    }
  | { status: 'error'; message: string; retrying: boolean }

export function canManageRoles(user: User): boolean {
  return user.permissions.includes('roles:manage')
}

export function canMonitor(user: User): boolean {
  return user.permissions.includes('monitoring:read')
}

export function canUseAdmin(user: User): boolean {
  return canManageRoles(user) || canMonitor(user)
}

export function firstAdminPath(user: User): string {
  if (canManageRoles(user)) {
    return '/admin/roles'
  }
  return '/admin/monitoring'
}

async function loadAdminWorkspace(
  user: User,
): Promise<{ permissions: PermissionEntry[]; roles: Role[] }> {
  if (!canManageRoles(user)) {
    return { permissions: [], roles: [] }
  }
  const [permissions, roles] = await Promise.all([
    fetchPermissions(),
    fetchRoles(),
  ])
  return { permissions, roles }
}

async function signedInState(user: User): Promise<AdminState> {
  const workspace = await loadAdminWorkspace(user)
  return { status: 'signed_in', user, ...workspace }
}

export async function loadAdminInitialState(): Promise<AdminState> {
  try {
    const setup = await fetchSetupStatus()
    if (setup.required) {
      return { status: 'setup' }
    }
    const user = await fetchAdminSession()
    if (user === null) {
      return { status: 'signed_out' }
    }
    return await signedInState(user)
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) {
      return { status: 'signed_out', notice: ADMIN_FORBIDDEN_MESSAGE }
    }
    if (isUnauthorized(error)) {
      return {
        status: 'signed_out',
        notice: SESSION_EXPIRED_MESSAGE,
      }
    }
    return {
      status: 'error',
      message: adminLoginErrorMessage(error),
      retrying: false,
    }
  }
}

export async function signInAdmin(input: LoginInput): Promise<User> {
  return loginAdmin(input)
}

export async function resolveAdminSignedIn(user: User): Promise<AdminState> {
  try {
    return await signedInState(user)
  } catch (error) {
    if (isUnauthorized(error)) {
      return { status: 'signed_out', notice: SESSION_EXPIRED_MESSAGE }
    }
    if (error instanceof ApiError && error.status === 403) {
      return { status: 'signed_out', notice: ADMIN_FORBIDDEN_MESSAGE }
    }
    return {
      status: 'error',
      message: adminLoginErrorMessage(error),
      retrying: false,
    }
  }
}
