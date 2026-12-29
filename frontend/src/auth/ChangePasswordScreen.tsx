import { Button, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { changePassword } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { useProduct } from '../productContext'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from './form-errors'
import {
  CHANGE_PASSWORD_SUCCESS_MESSAGE,
  changePasswordErrorMessage,
} from './messages'
import PasswordRequirements from './PasswordRequirements'
import './auth.css'

interface ChangePasswordScreenProps {
  onSessionExpired: () => void
}

interface FormErrors {
  currentPassword?: string
  newPassword?: string
  confirmPassword?: string
  form?: string
}

export default function ChangePasswordScreen({
  onSessionExpired,
}: ChangePasswordScreenProps) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [changed, setChanged] = useState(false)
  const product = useProduct()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (newPassword !== confirmPassword) {
      setErrors({ confirmPassword: PASSWORD_CONFIRMATION_MISMATCH })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      })
      setChanged(true)
    } catch (error) {
      if (isUnauthorized(error)) {
        onSessionExpired()
        return
      }
      const mapped = changePasswordErrorMessage(error)
      applyFieldError(
        mapped.field,
        mapped.message,
        {
          current_password: (message) =>
            setErrors({ currentPassword: message }),
          new_password: (message) => setErrors({ newPassword: message }),
        },
        (message) => setErrors({ form: message }),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="change-password-title">
        <header className="auth-card-header">
          <p className="eyebrow">{product.name}</p>
          <h1 id="change-password-title">Đổi mật khẩu</h1>
          <p className="lede">
            Nhập mật khẩu hiện tại và mật khẩu mới cho tài khoản của bạn.
          </p>
        </header>

        {changed ? (
          <div className="auth-form">
            <p className="auth-notice" role="status">
              {CHANGE_PASSWORD_SUCCESS_MESSAGE}
            </p>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {errors.form && (
              <p className="form-error" role="alert">
                {errors.form}
              </p>
            )}

            <Field
              id="current-password"
              label="Mật khẩu hiện tại"
              error={
                errors.currentPassword ? (
                  <span role="alert">{errors.currentPassword}</span>
                ) : undefined
              }
            >
              <Input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                aria-required="true"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </Field>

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
              {submitting ? 'Đang đổi…' : 'Đổi mật khẩu'}
            </Button>
          </form>
        )}

        <p className="auth-switch">
          <Link className="auth-link" to={product.homePath}>
            Về {product.name}
          </Link>
        </p>
      </section>
    </main>
  )
}
