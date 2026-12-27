import { useState, type FormEvent, type ReactNode } from 'react'
import { register, type User } from '../api/auth'
import { authErrorMessage } from './messages'
import './auth.css'

interface AuthScreenProps {
  onAuthenticated: (user: User) => void
}

interface FormErrors {
  email?: string
  password?: string
  confirmPassword?: string
  form?: string
}

interface FieldProps {
  id: string
  label: string
  name: string
  type: 'email' | 'password'
  autoComplete: string
  value: string
  onChange: (value: string) => void
  error?: string
  describedBy?: string
  children?: ReactNode
}

function Field({
  id,
  label,
  name,
  type,
  autoComplete,
  value,
  onChange,
  error,
  describedBy,
  children,
}: FieldProps) {
  const errorId = `${id}-error`
  const ariaDescribedBy =
    [describedBy, error ? errorId : null].filter(Boolean).join(' ') || undefined

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={ariaDescribedBy}
        required
      />
      {children}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export default function AuthScreen({ onAuthenticated }: AuthScreenProps) {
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
      const user = await register({ email, password })
      onAuthenticated(user)
    } catch (error) {
      const mapped = authErrorMessage(error)
      if (mapped.field === 'email') {
        setErrors({ email: mapped.message })
      } else if (mapped.field === 'password') {
        setErrors({ password: mapped.message })
      } else {
        setErrors({ form: mapped.message })
      }
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="register-title">
        <header className="auth-card-header">
          <p className="eyebrow">Sổ ghi chú</p>
          <h1 id="register-title">Đăng ký</h1>
          <p className="lede">
            Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.
          </p>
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
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={setEmail}
            error={errors.email}
          />

          <Field
            id="password"
            label="Mật khẩu"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            error={errors.password}
            describedBy="password-requirements"
          >
            <ul id="password-requirements" className="requirements">
              <li>Từ 15 đến 128 ký tự.</li>
              <li>Khoảng trắng và mọi ký tự đều được phép.</li>
              <li>Không yêu cầu chữ hoa, chữ số hay ký hiệu đặc biệt.</li>
              <li>Không dùng mật khẩu phổ biến.</li>
            </ul>
          </Field>

          <Field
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
            {submitting ? 'Đang đăng ký…' : 'Đăng ký'}
          </button>
        </form>
      </section>
    </main>
  )
}
