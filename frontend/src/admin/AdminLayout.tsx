import { Button } from '@0xd33p/ui'
import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { clearAdminSession } from '../api/adminSession'
import { logout, type User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { authErrorMessage } from '../auth/messages'
import '../app-shell.css'
import { canManageRoles, canMonitor } from './session'
import './styles/shell.css'

interface AdminLayoutProps {
  user: User
  onSignedOut: () => void
}

export default function AdminLayout({ user, onSignedOut }: AdminLayoutProps) {
  const [signingOut, setSigningOut] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canReadNotes = user.permissions.includes('notes:read')
  const canManage = canManageRoles(user)
  const canMonitorArea = canMonitor(user)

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
        onSignedOut()
        return
      }
      setError(authErrorMessage(failure).message)
      setSigningOut(false)
    }
  }

  async function handleLeaveAdmin() {
    if (leaving) {
      return
    }
    setLeaving(true)
    setError(null)
    try {
      await clearAdminSession()
      window.location.assign('/notes')
    } catch (failure) {
      if (isUnauthorized(failure)) {
        window.location.assign('/notes')
        return
      }
      setError(authErrorMessage(failure).message)
      setLeaving(false)
    }
  }

  return (
    <div className="shell admin-shell">
      <header className="app-header admin-header">
        <div className="brand">
          <p className="eyebrow">Khu vực quản trị</p>
          <span className="brand-title">Quản trị hệ thống</span>
        </div>
        <div className="admin-header-actions">
          {canReadNotes && (
            <Button
              type="button"
              variant="secondary"
              onClick={handleLeaveAdmin}
              loading={leaving}
            >
              {leaving ? 'Đang rời…' : 'Về Sổ ghi chú'}
            </Button>
          )}
          <span className="user-email" aria-label="Email đang đăng nhập">
            {user.email}
          </span>
          <Button
            type="button"
            variant="secondary"
            onClick={handleSignOut}
            loading={signingOut}
          >
            {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </Button>
        </div>
      </header>

      {error && (
        <p className="form-error shell-error" role="alert">
          {error}
        </p>
      )}

      <div className="admin-body">
        <nav className="admin-nav" aria-label="Khu vực quản trị">
          {canManage && (
            <>
              <p className="admin-nav-heading">Quản trị</p>
              <NavLink
                to="/admin/roles"
                className={({ isActive }) =>
                  isActive
                    ? 'admin-nav-link admin-nav-link-active'
                    : 'admin-nav-link'
                }
              >
                Vai trò &amp; quyền
              </NavLink>
              <NavLink
                to="/admin/users"
                className={({ isActive }) =>
                  isActive
                    ? 'admin-nav-link admin-nav-link-active'
                    : 'admin-nav-link'
                }
              >
                Người dùng
              </NavLink>
            </>
          )}
          {canMonitorArea && (
            <>
              <p className="admin-nav-heading">Hệ thống</p>
              <NavLink
                to="/admin/monitoring"
                className={({ isActive }) =>
                  isActive
                    ? 'admin-nav-link admin-nav-link-active'
                    : 'admin-nav-link'
                }
              >
                Giám sát
              </NavLink>
            </>
          )}
        </nav>
        <div className="admin-content">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
