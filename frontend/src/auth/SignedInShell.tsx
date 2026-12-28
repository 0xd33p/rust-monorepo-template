import { useState } from 'react'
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
  const canManage = user.permissions.includes('roles:manage')
  const [view, setView] = useState<'notes' | 'admin'>('notes')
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
            {view === 'admin' ? 'Quản trị hệ thống' : 'Ghi chú của bạn'}
          </span>
        </div>
        {canManage && (
          <nav className="shell-nav" aria-label="Khu vực làm việc">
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
            <button
              type="button"
              className={
                view === 'admin' ? 'nav-button nav-button-active' : 'nav-button'
              }
              onClick={handleOpenAdmin}
              disabled={loadingAdmin}
              aria-pressed={view === 'admin'}
            >
              {loadingAdmin ? 'Đang tải…' : 'Quản trị'}
            </button>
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
      ) : (
        <NotesScreen
          initialNotes={initialNotes}
          onSessionExpired={onSessionExpired}
        />
      )}
    </div>
  )
}
