import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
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
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { resetPassword } from '../api/auth'
import AuthLayout from './AuthLayout'
import { AuthFieldError, AuthFormError } from './auth-ui'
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
    <AuthLayout labelledBy="reset-password-title">
      <Card>
        <CardHeader>
          <CardTitle
            id="reset-password-title"
            role="heading"
            aria-level={1}
          >
            Đặt lại mật khẩu
          </CardTitle>
          <CardDescription>
            Nhập mật khẩu mới cho tài khoản của bạn.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {invalidToken ? (
            <>
              <AuthFormError>
                {tokenError ?? INVALID_RESET_TOKEN_MESSAGE}
              </AuthFormError>
              <FieldDescription className="text-center">
                <Link
                  to="/forgot-password"
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  Yêu cầu email đặt lại mật khẩu mới
                </Link>
              </FieldDescription>
              <FieldDescription className="text-center">
                <Link
                  to="/login"
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  Quay lại đăng nhập
                </Link>
              </FieldDescription>
            </>
          ) : (
            <>
              <form onSubmit={handleSubmit} noValidate>
                <FieldGroup>
                  {errors.form && (
                    <AuthFormError>{errors.form}</AuthFormError>
                  )}
                  <Field
                    data-invalid={errors.newPassword ? true : undefined}
                  >
                    <FieldLabel htmlFor="new-password">Mật khẩu mới</FieldLabel>
                    <Input
                      id="new-password"
                      name="newPassword"
                      type="password"
                      autoComplete="new-password"
                      aria-required="true"
                      aria-invalid={
                        errors.newPassword ? true : undefined
                      }
                      aria-describedby={
                        errors.newPassword
                          ? 'password-requirements new-password-error'
                          : 'password-requirements'
                      }
                      value={newPassword}
                      onChange={(event) =>
                        setNewPassword(event.target.value)
                      }
                    />
                    {errors.newPassword && (
                      <AuthFieldError id="new-password-error">
                        {errors.newPassword}
                      </AuthFieldError>
                    )}
                    <PasswordRequirements id="password-requirements" />
                  </Field>
                  <Field
                    data-invalid={
                      errors.confirmPassword ? true : undefined
                    }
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
                      <AuthFieldError id="confirm-password-error">
                        {errors.confirmPassword}
                      </AuthFieldError>
                    )}
                  </Field>
                  <Field>
                    <Button
                      type="submit"
                      className="w-full"
                      disabled={submitting}
                      aria-busy={submitting ? true : undefined}
                    >
                      {submitting
                        ? 'Đang đặt lại…'
                        : 'Đặt lại mật khẩu'}
                    </Button>
                  </Field>
                </FieldGroup>
              </form>
              <FieldDescription className="text-center">
                <Link
                  to="/login"
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  Quay lại đăng nhập
                </Link>
              </FieldDescription>
            </>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
