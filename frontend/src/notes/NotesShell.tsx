import { Button } from '@0xd33p/ui'
import { useState } from 'react'
import { logout, type User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import type { Note } from '../api/notes'
import { authErrorMessage } from '../auth/messages'
import '../app-shell.css'
import NotesScreen from './NotesScreen'

interface NotesShellProps {
  user: User
  initialNotes: Note[]
  onSignedOut: () => void
  onSessionExpired: () => void
}

export default function NotesShell({
  user,
  initialNotes,
  onSignedOut,
  onSessionExpired,
}: NotesShellProps) {
  const canReadNotes = user.permissions.includes('notes:read')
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

  return (
    <div className="shell">
      <header className="app-header">
        <div className="brand">
          <p className="eyebrow">Sổ ghi chú</p>
          <span className="brand-title">Ghi chú của bạn</span>
        </div>
        <div className="user">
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

      {canReadNotes ? (
        <NotesScreen
          initialNotes={initialNotes}
          onSessionExpired={onSessionExpired}
        />
      ) : (
        <main className="notes-main">
          <section className="notes-panel" aria-labelledby="no-notes-access">
            <div className="panel-heading">
              <p className="eyebrow">Quyền truy cập</p>
              <h1 id="no-notes-access">
                Tài khoản của bạn không có quyền sử dụng Sổ ghi chú
              </h1>
            </div>
            <p className="lede">
              Hãy liên hệ quản trị viên để được cấp quyền ghi chú phù hợp.
            </p>
          </section>
        </main>
      )}
    </div>
  )
}
