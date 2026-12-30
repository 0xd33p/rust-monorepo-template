import { lazy, Suspense, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import type { Role } from '../api/admin'
import type { User } from '../api/auth'
import { SESSION_EXPIRED_MESSAGE } from '../api/messages'
import SessionErrorScreen from '../auth/SessionErrorScreen'
import SetupScreen from '../setup/SetupScreen'
import AdminDenied from './AdminDenied'
import AdminLayout from './AdminLayout'
import AdminLoginScreen from './AdminLoginScreen'
import RolesScreen from './RolesScreen'
import {
  canManageRoles,
  canMonitor,
  firstAdminPath,
  loadAdminInitialState,
  resolveAdminSignedIn,
  type AdminState,
} from './session'
import UsersScreen from './UsersScreen'

const MonitoringScreen = lazy(() => import('../monitoring/MonitoringScreen'))

interface AdminAppProps {
  initial: AdminState
}

export default function AdminApp({ initial }: AdminAppProps) {
  const [state, setState] = useState<AdminState>(initial)

  async function handleRetry() {
    if (state.status !== 'error' || state.retrying) {
      return
    }
    setState({ ...state, retrying: true })
    const next = await loadAdminInitialState()
    setState(next)
  }

  async function handleAuthenticated(user: User) {
    setState(await resolveAdminSignedIn(user))
  }

  async function handleSetupCompleted() {
    setState(await loadAdminInitialState())
  }

  function handleRoleSaved(role: Role) {
    setState((current) => {
      if (current.status !== 'signed_in') {
        return current
      }
      const exists = current.roles.some((item) => item.id === role.id)
      return {
        ...current,
        roles: exists
          ? current.roles.map((item) => (item.id === role.id ? role : item))
          : [...current.roles, role],
      }
    })
  }

  function handleRoleDeleted(id: string) {
    setState((current) =>
      current.status === 'signed_in'
        ? { ...current, roles: current.roles.filter((role) => role.id !== id) }
        : current,
    )
  }

  function handleSessionExpired() {
    setState({ status: 'signed_out', notice: SESSION_EXPIRED_MESSAGE })
  }

  if (state.status === 'setup') {
    return (
      <SetupScreen
        onAuthenticated={async () => {
          setState({ status: 'signed_out' })
        }}
        onSetupCompleted={handleSetupCompleted}
      />
    )
  }

  if (state.status === 'signed_out') {
    return (
      <AdminLoginScreen
        notice={state.notice}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  if (state.status === 'error') {
    return (
      <SessionErrorScreen
        message={state.message}
        retrying={state.retrying}
        onRetry={handleRetry}
        eyebrow="Khu vực quản trị"
        title="Không thể kiểm tra phiên quản trị"
      />
    )
  }

  const canManage = canManageRoles(state.user)
  const canMonitorArea = canMonitor(state.user)

  return (
    <Routes>
      <Route
        element={
          <AdminLayout
            user={state.user}
            onSignedOut={() => setState({ status: 'signed_out' })}
            onSessionExpired={handleSessionExpired}
          />
        }
      >
        <Route
          index
          element={<Navigate to={firstAdminPath(state.user)} replace />}
        />
        <Route
          path="roles"
          element={
            canManage ? (
              <RolesScreen
                permissions={state.permissions}
                roles={state.roles}
                onRoleSaved={handleRoleSaved}
                onRoleDeleted={handleRoleDeleted}
                onSessionExpired={handleSessionExpired}
              />
            ) : (
              <AdminDenied />
            )
          }
        />
        <Route
          path="users"
          element={
            canManage ? (
              <UsersScreen
                roles={state.roles}
                onSessionExpired={handleSessionExpired}
              />
            ) : (
              <AdminDenied />
            )
          }
        />
        <Route
          path="monitoring"
          element={
            canMonitorArea ? (
              <Suspense
                fallback={
                  <p className="text-sm text-muted-foreground" role="status">
                    Đang tải màn hình giám sát…
                  </p>
                }
              >
                <MonitoringScreen onSessionExpired={handleSessionExpired} />
              </Suspense>
            ) : (
              <AdminDenied />
            )
          }
        />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  )
}
