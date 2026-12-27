import { useState } from 'react'
import { isUnauthorized, logout, type User } from '../api/auth'
import { authErrorMessage } from './messages'
import './shell.css'

interface SignedInShellProps {
  user: User
  onSignedOut: () => void
  onSessionExpired: () => void
}

export default function SignedInShell({
  user,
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

      <main className="shell-main">
        <section className="empty-panel" aria-labelledby="signed-in-title">
          <p className="eyebrow">Đã đăng nhập</p>
          <h1 id="signed-in-title">Xin chào, bạn đã sẵn sàng.</h1>
          <p className="lede">
            Đang đăng nhập bằng: <strong>{user.email}</strong>
          </p>
          <p className="hint">
            Tính năng tạo và quản lý ghi chú sẽ được bổ sung ở bước tiếp theo.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </section>
      </main>
    </div>
  )
}
