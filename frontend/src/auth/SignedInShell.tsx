import { useState } from 'react'
import { logout, type User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import type { Note } from '../api/notes'
import NotesScreen from '../notes/NotesScreen'
import { authErrorMessage } from './messages'
import './shell.css'

interface SignedInShellProps {
  user: User
  initialNotes: Note[]
  onSignedOut: () => void
  onSessionExpired: () => void
}

export default function SignedInShell({
  user,
  initialNotes,
  onSignedOut,
  onSessionExpired,
}: SignedInShellProps) {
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

      <NotesScreen
        initialNotes={initialNotes}
        onSessionExpired={onSessionExpired}
      />
    </div>
  )
}
