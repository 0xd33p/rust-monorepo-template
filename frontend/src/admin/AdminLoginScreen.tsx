import { Button, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
import type { User } from '../api/auth'
import { useProduct } from '../productContext'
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
  const product = useProduct()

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

          <Field id="admin-email" label="Email">
            <Input
              name="admin-email"
              type="email"
              autoComplete="email"
              aria-required="true"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <Field id="admin-password" label="Mật khẩu">
            <Input
              name="admin-password"
              type="password"
              autoComplete="current-password"
              aria-required="true"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>

          <Button type="submit" size="lg" loading={submitting}>
            {submitting ? 'Đang đăng nhập…' : 'Đăng nhập quản trị'}
          </Button>
        </form>

        <p className="auth-switch">
          <a className="admin-back-link" href={product.homePath}>
            Về {product.name}
          </a>
        </p>
      </section>
    </main>
  )
}
