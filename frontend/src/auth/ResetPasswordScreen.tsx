import { Button, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { resetPassword } from '../api/auth'
import { useProduct } from '../productContext'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from './form-errors'
import {
  INVALID_RESET_TOKEN_MESSAGE,
  resetPasswordErrorMessage,
} from './messages'
import PasswordRequirements from './PasswordRequirements'
import { resetTokenFromHash } from './reset-token'
import './auth.css'

interface ResetPasswordScreenProps {
  onResetSuccess: () => void
}

interface FormErrors {
  newPassword?: string
  confirmPassword?: string
  form?: string
}

export default function ResetPasswordScreen({
  onResetSuccess,
}: ResetPasswordScreenProps) {
  const location = useLocation()
  const product = useProduct()
  const token = resetTokenFromHash(location.hash)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [tokenError, setTokenError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const rejectedToken = tokenError !== null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || token === null) {
      return
    }

    if (newPassword !== confirmPassword) {
      setErrors({ confirmPassword: PASSWORD_CONFIRMATION_MISMATCH })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      await resetPassword({ token, new_password: newPassword })
      onResetSuccess()
    } catch (error) {
      const mapped = resetPasswordErrorMessage(error)
      if (mapped.field === 'token') {
        setTokenError(mapped.message)
      } else {
        applyFieldError(
          mapped.field,
          mapped.message,
          {
            new_password: (message) => setErrors({ newPassword: message }),
          },
          (message) => setErrors({ form: message }),
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  const invalidToken = token === null || rejectedToken

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="reset-password-title">
        <header className="auth-card-header">
          <p className="eyebrow">{product.name}</p>
          <h1 id="reset-password-title">Đặt lại mật khẩu</h1>
          <p className="lede">
            Nhập mật khẩu mới cho tài khoản của bạn.
          </p>
        </header>

        {invalidToken ? (
          <div className="auth-form">
            <p className="form-error" role="alert">
              {tokenError ?? INVALID_RESET_TOKEN_MESSAGE}
            </p>
            <p className="auth-switch">
              <Link className="auth-link" to="/forgot-password">
                Yêu cầu email đặt lại mật khẩu mới
              </Link>
            </p>
            <p className="auth-switch">
              <Link className="auth-link" to="/login">
                Quay lại đăng nhập
              </Link>
            </p>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {errors.form && (
              <p className="form-error" role="alert">
                {errors.form}
              </p>
            )}

            <div className="auth-field-stack">
              <Field
                id="new-password"
                label="Mật khẩu mới"
                error={
                  errors.newPassword ? (
                    <span role="alert">{errors.newPassword}</span>
                  ) : undefined
                }
              >
                <Input
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  aria-required="true"
                  aria-describedby="password-requirements"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </Field>
              <PasswordRequirements id="password-requirements" />
            </div>

            <Field
              id="confirm-password"
              label="Xác nhận mật khẩu mới"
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
              {submitting ? 'Đang đặt lại…' : 'Đặt lại mật khẩu'}
            </Button>
          </form>
        )}

        {!invalidToken && (
          <p className="auth-switch">
            <Link className="auth-link" to="/login">
              Quay lại đăng nhập
            </Link>
          </p>
        )}
      </section>
    </main>
  )
}
