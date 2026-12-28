import { Suspense, lazy, useState } from 'react'
import {
  fetchPermissions,
  fetchRoles,
  type PermissionEntry,
  type Role,
} from '../api/admin'
import { logout, type User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import type { Note } from '../api/notes'
import AdminScreen from '../admin/AdminScreen'
import { adminErrorMessage } from '../admin/messages'
import NotesScreen from '../notes/NotesScreen'
import { authErrorMessage } from './messages'
import './shell.css'

const MonitoringScreen = lazy(() => import('../monitoring/MonitoringScreen'))

interface SignedInShellProps {
  user: User
  initialNotes: Note[]
  onSignedOut: () => void
  onSessionExpired: () => void
}

interface AdminData {
  permissions: PermissionEntry[]
  roles: Role[]
}

export default function SignedInShell({
  user,
  initialNotes,
  onSignedOut,
  onSessionExpired,
}: SignedInShellProps) {
  const canReadNotes = user.permissions.includes('notes:read')
  const canManage = user.permissions.includes('roles:manage')
  const canMonitor = user.permissions.includes('monitoring:read')
  const hasNavigation = canManage || canMonitor
  const [view, setView] = useState<'notes' | 'admin' | 'monitoring'>(() =>
    canReadNotes ? 'notes' : canMonitor ? 'monitoring' : 'notes',
  )
  const [adminData, setAdminData] = useState<AdminData | null>(null)
  const [loadingAdmin, setLoadingAdmin] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSignOut() {
    if (signingOut) {
      return
    }

    setSigningOut(true)
    setError(null)
    try {
      await logout()
      onSignedOut()
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(authErrorMessage(failure).message)
      setSigningOut(false)
    }
  }

  async function handleOpenAdmin() {
    if (!canManage || view === 'admin' || loadingAdmin) {
      return
    }
    setLoadingAdmin(true)
    setError(null)
    try {
      const [permissions, roles] = await Promise.all([
        fetchPermissions(),
        fetchRoles(),
      ])
      setAdminData({ permissions, roles })
      setView('admin')
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(adminErrorMessage(failure).message)
    } finally {
      setLoadingAdmin(false)
    }
  }

  return (
    <div className="shell">
      <header className="app-header">
        <div className="brand">
          <p className="eyebrow">Sổ ghi chú</p>
          <span className="brand-title">
            {view === 'admin'
              ? 'Quản trị hệ thống'
              : view === 'monitoring'
                ? 'Giám sát hệ thống'
                : 'Ghi chú của bạn'}
          </span>
        </div>
        {hasNavigation && (
          <nav className="shell-nav" aria-label="Khu vực làm việc">
            {canReadNotes && (
              <button
                type="button"
                className={
                  view === 'notes' ? 'nav-button nav-button-active' : 'nav-button'
                }
                onClick={() => setView('notes')}
                aria-pressed={view === 'notes'}
              >
                Ghi chú
              </button>
            )}
            {canMonitor && (
              <button
                type="button"
                className={
                  view === 'monitoring'
                    ? 'nav-button nav-button-active'
                    : 'nav-button'
                }
                onClick={() => {
                  setError(null)
                  setView('monitoring')
                }}
                aria-pressed={view === 'monitoring'}
              >
                Giám sát
              </button>
            )}
            {canManage && (
              <button
                type="button"
                className={
                  view === 'admin'
                    ? 'nav-button nav-button-active'
                    : 'nav-button'
                }
                onClick={handleOpenAdmin}
                disabled={loadingAdmin}
                aria-pressed={view === 'admin'}
              >
                {loadingAdmin ? 'Đang tải…' : 'Quản trị'}
              </button>
            )}
          </nav>
        )}
        <div className="user">
          <span className="user-email" aria-label="Email đang đăng nhập">
            {user.email}
          </span>
          <button
            type="button"
            className="secondary-button"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </button>
        </div>
      </header>

      {error && (
        <p className="form-error shell-error" role="alert">
          {error}
        </p>
      )}

      {view === 'admin' && canManage && adminData ? (
        <AdminScreen
          initialPermissions={adminData.permissions}
          initialRoles={adminData.roles}
          onSessionExpired={onSessionExpired}
        />
      ) : view === 'monitoring' && canMonitor ? (
        <Suspense
          fallback={
            <p className="shell-loading" role="status">
              Đang tải màn hình giám sát…
            </p>
          }
        >
          <MonitoringScreen onSessionExpired={onSessionExpired} />
        </Suspense>
      ) : !canReadNotes ? (
        <main className="notes-main">
          <section className="notes-panel">
            <div className="panel-heading">
              <p className="eyebrow">Quyền truy cập</p>
              <h1>Chọn mục trong thanh điều hướng để tiếp tục</h1>
            </div>
          </section>
        </main>
      ) : (
        <NotesScreen
          initialNotes={initialNotes}
          onSessionExpired={onSessionExpired}
        />
      )}
    </div>
  )
}
