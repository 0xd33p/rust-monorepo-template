import { Button, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { login, register, type User } from '../api/auth'
import { useProduct } from '../productContext'
import PasswordRequirements from './PasswordRequirements'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from './form-errors'
import { authErrorMessage } from './messages'
import './auth.css'

export type AuthMode = 'register' | 'login'

interface AuthScreenProps {
  mode: AuthMode
  notice?: string
  onAuthenticated: (user: User) => Promise<void>
  onModeChange: () => void
}

interface FormErrors {
  email?: string
  password?: string
  confirmPassword?: string
  form?: string
}

export default function AuthScreen({
  mode,
  notice,
  onAuthenticated,
  onModeChange,
}: AuthScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const product = useProduct()
  const isRegister = mode === 'register'

  function switchMode() {
    if (submitting) {
      return
    }
    onModeChange()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (isRegister && password !== confirmPassword) {
      setErrors({ confirmPassword: PASSWORD_CONFIRMATION_MISMATCH })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      const user = isRegister
        ? await register({ email, password })
        : await login({ email, password })
      await onAuthenticated(user)
    } catch (error) {
      const mapped = authErrorMessage(error)
      applyFieldError(
        mapped.field,
        mapped.message,
        {
          email: (message) => setErrors({ email: message }),
          password: (message) => setErrors({ password: message }),
        },
        (message) => setErrors({ form: message }),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <header className="auth-card-header">
          <p className="eyebrow">{product.name}</p>
          <h1 id="auth-title">{isRegister ? 'Đăng ký' : 'Đăng nhập'}</h1>
          <p className="lede">
            {isRegister
              ? product.authCopy.registerDescription
              : product.authCopy.loginDescription}
          </p>
          {notice && (
            <p className="auth-notice" role="status">
              {notice}
            </p>
          )}
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {errors.form && (
            <p className="form-error" role="alert">
              {errors.form}
            </p>
          )}

          <Field
            id="email"
            label="Email"
            error={
              errors.email ? (
                <span role="alert">{errors.email}</span>
              ) : undefined
            }
          >
            <Input
              name="email"
              type="email"
              autoComplete="email"
              aria-required="true"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>

          <div className="auth-field-stack">
            <Field
              id="password"
              label="Mật khẩu"
              error={
                errors.password ? (
                  <span role="alert">{errors.password}</span>
                ) : undefined
              }
            >
              <Input
                name="password"
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                aria-required="true"
                aria-describedby={
                  isRegister ? 'password-requirements' : undefined
                }
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            {isRegister && <PasswordRequirements id="password-requirements" />}
          </div>

          {!isRegister && (
            <p className="auth-forgot">
              <Link className="auth-link" to="/forgot-password">
                Quên mật khẩu?
              </Link>
            </p>
          )}

          {isRegister && (
            <Field
              id="confirm-password"
              label="Xác nhận mật khẩu"
              error={
                errors.confirmPassword ? (
                  <span role="alert">{errors.confirmPassword}</span>
                ) : undefined
              }
            >
              <Input
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                aria-required="true"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </Field>
          )}

          <Button type="submit" size="lg" loading={submitting}>
            {isRegister
              ? submitting
                ? 'Đang đăng ký…'
                : 'Đăng ký'
              : submitting
                ? 'Đang đăng nhập…'
                : 'Đăng nhập'}
          </Button>
        </form>

        <p className="auth-switch">
          {isRegister ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}
          <Button
            variant="ghost"
            size="sm"
            onClick={switchMode}
            disabled={submitting}
          >
            {isRegister ? 'Đăng nhập' : 'Đăng ký'}
          </Button>
        </p>
      </section>
    </main>
  )
}
