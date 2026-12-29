import { Button } from '@0xd33p/ui'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { logout, type User } from '../../api/auth'
import { isUnauthorized } from '../../api/client'
import { authErrorMessage } from '../../auth/messages'
import { useProduct } from '../../productContext'
import '../../app-shell.css'

interface NotesShellProps {
  user: User
  onSignedOut: () => void
  onSessionExpired: () => void
  children: ReactNode
}

export default function NotesShell({
  user,
  onSignedOut,
  onSessionExpired,
  children,
}: NotesShellProps) {
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const product = useProduct()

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
          <p className="eyebrow">{product.name}</p>
          <span className="brand-title">Ghi chú của bạn</span>
        </div>
        <div className="user">
          <span className="user-email" aria-label="Email đang đăng nhập">
            {user.email}
          </span>
          <Link className="header-link" to="/change-password">
            Đổi mật khẩu
          </Link>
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

      {children}
    </div>
  )
}
