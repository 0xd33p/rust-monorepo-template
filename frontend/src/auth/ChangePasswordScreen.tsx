import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { changePassword } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { useProduct } from '../productContext'
import { AuthFormError, AuthNotice } from './auth-ui'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from './form-errors'
import {
  CHANGE_PASSWORD_SUCCESS_MESSAGE,
  changePasswordErrorMessage,
} from './messages'
import PasswordRequirements from './PasswordRequirements'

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
    <section
      aria-labelledby="change-password-title"
      className="mx-auto w-full max-w-md"
    >
      <Card>
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {product.name}
          </p>
          <CardTitle
            id="change-password-title"
            role="heading"
            aria-level={1}
          >
            Đổi mật khẩu
          </CardTitle>
          <CardDescription>
            Nhập mật khẩu hiện tại và mật khẩu mới cho tài khoản của bạn.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {changed ? (
            <AuthNotice>{CHANGE_PASSWORD_SUCCESS_MESSAGE}</AuthNotice>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              <FieldGroup>
                {errors.form && <AuthFormError>{errors.form}</AuthFormError>}
                <Field
                  data-invalid={errors.currentPassword ? true : undefined}
                >
                  <FieldLabel htmlFor="current-password">
                    Mật khẩu hiện tại
                  </FieldLabel>
                  <Input
                    id="current-password"
                    name="currentPassword"
                    type="password"
                    autoComplete="current-password"
                    aria-required="true"
                    aria-invalid={
                      errors.currentPassword ? true : undefined
                    }
                    aria-describedby={
                      errors.currentPassword
                        ? 'current-password-error'
                        : undefined
                    }
                    value={currentPassword}
                    onChange={(event) =>
                      setCurrentPassword(event.target.value)
                    }
                  />
                  {errors.currentPassword && (
                    <FieldError id="current-password-error">
                      {errors.currentPassword}
                    </FieldError>
                  )}
                </Field>
                <Field data-invalid={errors.newPassword ? true : undefined}>
                  <FieldLabel htmlFor="new-password">
                    Mật khẩu mới
                  </FieldLabel>
                  <Input
                    id="new-password"
                    name="newPassword"
                    type="password"
                    autoComplete="new-password"
                    aria-required="true"
                    aria-invalid={errors.newPassword ? true : undefined}
                    aria-describedby={
                      errors.newPassword
                        ? 'password-requirements new-password-error'
                        : 'password-requirements'
                    }
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  {errors.newPassword && (
                    <FieldError id="new-password-error">
                      {errors.newPassword}
                    </FieldError>
                  )}
                  <PasswordRequirements id="password-requirements" />
                </Field>
                <Field
                  data-invalid={errors.confirmPassword ? true : undefined}
                >
                  <FieldLabel htmlFor="confirm-password">
                    Xác nhận mật khẩu mới
                  </FieldLabel>
                  <Input
                    id="confirm-password"
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    aria-required="true"
                    aria-invalid={
                      errors.confirmPassword ? true : undefined
                    }
                    aria-describedby={
                      errors.confirmPassword
                        ? 'confirm-password-error'
                        : undefined
                    }
                    value={confirmPassword}
                    onChange={(event) =>
                      setConfirmPassword(event.target.value)
                    }
                  />
                  {errors.confirmPassword && (
                    <FieldError id="confirm-password-error">
                      {errors.confirmPassword}
                    </FieldError>
                  )}
                </Field>
                <Field>
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={submitting}
                    aria-busy={submitting ? true : undefined}
                  >
                    {submitting ? 'Đang đổi…' : 'Đổi mật khẩu'}
                  </Button>
                </Field>
              </FieldGroup>
            </form>
          )}
          <FieldDescription className="text-center">
            <Link
              to={product.homePath}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Về {product.name}
            </Link>
          </FieldDescription>
        </CardContent>
      </Card>
    </section>
  )
}
