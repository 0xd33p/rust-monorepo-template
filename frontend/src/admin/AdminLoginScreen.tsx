import { useState, type FormEvent } from 'react'
import type { User } from '../api/auth'
import AuthField from '../auth/AuthField'
import '../auth/auth.css'
import { adminLoginErrorMessage } from './messages'
import { signInAdmin } from './session'
import './styles/login.css'

interface AdminLoginScreenProps {
  notice?: string
  onAuthenticated: (user: User) => Promise<void>
}

export default function AdminLoginScreen({
  notice,
  onAuthenticated,
}: AdminLoginScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }
    setSubmitting(true)
    setFormError(null)
    try {
      const user = await signInAdmin({ email, password })
      await onAuthenticated(user)
    } catch (error) {
      setFormError(adminLoginErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page admin-login-page">
      <section className="auth-card" aria-labelledby="admin-login-title">
        <header className="auth-card-header">
          <p className="eyebrow">Khu vực quản trị</p>
          <h1 id="admin-login-title">Đăng nhập quản trị</h1>
          <p className="lede">
            Nhập lại email và mật khẩu để mở khu vực quản trị hệ thống.
          </p>
          {notice && (
            <p className="auth-notice" role="status">
              {notice}
            </p>
          )}
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}

          <AuthField
            id="admin-email"
            label="Email"
            name="admin-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={setEmail}
          />

          <AuthField
            id="admin-password"
            label="Mật khẩu"
            name="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />

          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập quản trị'}
          </button>
        </form>

        <p className="auth-switch">
          <a className="admin-back-link" href="/notes">
            Về Sổ ghi chú
          </a>
        </p>
      </section>
    </main>
  )
}
