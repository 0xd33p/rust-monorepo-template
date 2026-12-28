import { Button, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
import { createFirstAdmin } from '../api/setup'
import type { User } from '../api/auth'
import { useProduct } from '../productContext'
import PasswordRequirements from '../auth/PasswordRequirements'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from '../auth/form-errors'
import '../auth/auth.css'
import { setupErrorMessage } from './messages'

interface SetupScreenProps {
  onAuthenticated: (user: User) => Promise<void>
  onSetupCompleted: () => Promise<void>
}

interface FormErrors {
  email?: string
  password?: string
  confirmPassword?: string
  form?: string
}

export default function SetupScreen({
  onAuthenticated,
  onSetupCompleted,
}: SetupScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const product = useProduct()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (password !== confirmPassword) {
      setErrors({ confirmPassword: PASSWORD_CONFIRMATION_MISMATCH })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      const user = await createFirstAdmin({ email, password })
      await onAuthenticated(user)
    } catch (error) {
      const mapped = setupErrorMessage(error)
      if (mapped.setupCompleted) {
        await onSetupCompleted()
        return
      }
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
      <section className="auth-card" aria-labelledby="setup-title">
        <header className="auth-card-header">
          <p className="eyebrow">{product.name}</p>
          <h1 id="setup-title">Thiết lập ban đầu</h1>
          <p className="lede">
            Tạo tài khoản quản trị đầu tiên để bắt đầu sử dụng ứng dụng.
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
                autoComplete="new-password"
                aria-required="true"
                aria-describedby="setup-password-requirements"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <PasswordRequirements id="setup-password-requirements" />
          </div>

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

          <Button type="submit" size="lg" loading={submitting}>
            {submitting ? 'Đang thiết lập…' : 'Hoàn tất thiết lập'}
          </Button>
        </form>
      </section>
    </main>
  )
}
