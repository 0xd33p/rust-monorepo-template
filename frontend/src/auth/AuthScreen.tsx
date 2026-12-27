import { useState, type FormEvent } from 'react'
import { login, register, type User } from '../api/auth'
import AuthField from './AuthField'
import { authErrorMessage } from './messages'
import './auth.css'

type AuthMode = 'register' | 'login'

interface AuthScreenProps {
  notice?: string
  onAuthenticated: (user: User) => Promise<void>
}

interface FormErrors {
  email?: string
  password?: string
  confirmPassword?: string
  form?: string
}

export default function AuthScreen({
  notice,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const isRegister = mode === 'register'

  function switchMode() {
    if (submitting) {
      return
    }
    setMode(isRegister ? 'login' : 'register')
    setPassword('')
    setConfirmPassword('')
    setErrors({})
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (isRegister && password !== confirmPassword) {
      setErrors({
        confirmPassword: 'Mật khẩu xác nhận không khớp. Vui lòng nhập lại.',
      })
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
      if (mapped.field === 'email') {
        setErrors({ email: mapped.message })
      } else if (mapped.field === 'password') {
        setErrors({ password: mapped.message })
      } else {
        setErrors({ form: mapped.message })
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <header className="auth-card-header">
          <p className="eyebrow">Sổ ghi chú</p>
          <h1 id="auth-title">{isRegister ? 'Đăng ký' : 'Đăng nhập'}</h1>
          <p className="lede">
            {isRegister
              ? 'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.'
              : 'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.'}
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

          <AuthField
            id="email"
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={setEmail}
            error={errors.email}
          />

          <AuthField
            id="password"
            label="Mật khẩu"
            name="password"
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            value={password}
            onChange={setPassword}
            error={errors.password}
            describedBy={isRegister ? 'password-requirements' : undefined}
          >
            {isRegister && (
              <ul id="password-requirements" className="requirements">
                <li>Từ 15 đến 128 ký tự.</li>
                <li>Khoảng trắng và mọi ký tự đều được phép.</li>
                <li>Không yêu cầu chữ hoa, chữ số hay ký hiệu đặc biệt.</li>
                <li>Không dùng mật khẩu phổ biến.</li>
              </ul>
            )}
          </AuthField>

          {isRegister && (
            <AuthField
              id="confirm-password"
              label="Xác nhận mật khẩu"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              error={errors.confirmPassword}
            />
          )}

          <button
            className="primary-button"
            type="submit"
            disabled={submitting}
          >
            {isRegister
              ? submitting
                ? 'Đang đăng ký…'
                : 'Đăng ký'
              : submitting
                ? 'Đang đăng nhập…'
                : 'Đăng nhập'}
          </button>
        </form>

        <p className="auth-switch">
          {isRegister ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}{' '}
          <button
            type="button"
            className="link-button"
            onClick={switchMode}
            disabled={submitting}
          >
            {isRegister ? 'Đăng nhập' : 'Đăng ký'}
          </button>
        </p>
      </section>
    </main>
  )
}
