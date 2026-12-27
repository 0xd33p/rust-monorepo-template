import { useState, type FormEvent } from 'react'
import { createFirstAdmin } from '../api/setup'
import type { User } from '../api/auth'
import AuthField from '../auth/AuthField'
import '../auth/auth.css'
import { setupErrorMessage } from './messages'

interface SetupScreenProps {
  tokenConfigured: boolean
  onAuthenticated: (user: User) => Promise<void>
  onSetupCompleted: () => Promise<void>
}

interface FormErrors {
  token?: string
  email?: string
  password?: string
  confirmPassword?: string
  form?: string
}

export default function SetupScreen({
  tokenConfigured,
  onAuthenticated,
  onSetupCompleted,
}: SetupScreenProps) {
  const [token, setToken] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (password !== confirmPassword) {
      setErrors({
        confirmPassword: 'Mật khẩu xác nhận không khớp. Vui lòng nhập lại.',
      })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      const user = await createFirstAdmin({ token, email, password })
      await onAuthenticated(user)
    } catch (error) {
      const mapped = setupErrorMessage(error)
      if (mapped.setupCompleted) {
        await onSetupCompleted()
        return
      }
      if (mapped.field === 'token') {
        setErrors({ token: mapped.message })
      } else if (mapped.field === 'email') {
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
      <section className="auth-card" aria-labelledby="setup-title">
        <header className="auth-card-header">
          <p className="eyebrow">Sổ ghi chú</p>
          <h1 id="setup-title">Thiết lập ban đầu</h1>
          <p className="lede">
            Nhập mã thiết lập và tài khoản quản trị đầu tiên để bắt đầu sử dụng
            ứng dụng.
          </p>
        </header>

        {!tokenConfigured ? (
          <p className="form-error setup-unavailable" role="alert">
            Chưa cấu hình mã thiết lập. Quản trị viên hệ thống cần đặt biến môi
            trường SETUP_TOKEN rồi khởi động lại máy chủ.
          </p>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {errors.form && (
              <p className="form-error" role="alert">
                {errors.form}
              </p>
            )}

            <AuthField
              id="setup-token"
              label="Mã thiết lập"
              name="token"
              type="password"
              autoComplete="off"
              value={token}
              onChange={setToken}
              error={errors.token}
            />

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
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
              error={errors.password}
              describedBy="setup-password-requirements"
            >
              <ul id="setup-password-requirements" className="requirements">
                <li>Từ 15 đến 128 ký tự.</li>
                <li>Khoảng trắng và mọi ký tự đều được phép.</li>
                <li>Không yêu cầu chữ hoa, chữ số hay ký hiệu đặc biệt.</li>
                <li>Không dùng mật khẩu phổ biến.</li>
              </ul>
            </AuthField>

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

            <button
              className="primary-button"
              type="submit"
              disabled={submitting}
            >
              {submitting ? 'Đang thiết lập…' : 'Hoàn tất thiết lập'}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
