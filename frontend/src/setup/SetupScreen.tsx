import { useState, type FormEvent } from 'react'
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
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { createFirstAdmin } from '../api/setup'
import type { User } from '../api/auth'
import AuthLayout from '../auth/AuthLayout'
import PasswordRequirements from '../auth/PasswordRequirements'
import { AuthFieldError, AuthFormError } from '../auth/auth-ui'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from '../auth/form-errors'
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

  const passwordDescribedBy = errors.password
    ? 'setup-password-requirements password-error'
    : 'setup-password-requirements'

  return (
    <AuthLayout labelledBy="setup-title">
      <Card>
        <CardHeader>
          <CardTitle id="setup-title" role="heading" aria-level={1}>
            Thiết lập ban đầu
          </CardTitle>
          <CardDescription>
            Tạo tài khoản quản trị đầu tiên để bắt đầu sử dụng ứng dụng.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} noValidate>
            <FieldGroup>
              {errors.form && <AuthFormError>{errors.form}</AuthFormError>}
              <Field data-invalid={errors.email ? true : undefined}>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  aria-required="true"
                  aria-invalid={errors.email ? true : undefined}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                {errors.email && (
                  <AuthFieldError id="email-error">
                    {errors.email}
                  </AuthFieldError>
                )}
              </Field>
              <Field data-invalid={errors.password ? true : undefined}>
                <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  aria-required="true"
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={passwordDescribedBy}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {errors.password && (
                  <AuthFieldError id="password-error">
                    {errors.password}
                  </AuthFieldError>
                )}
                <PasswordRequirements id="setup-password-requirements" />
              </Field>
              <Field data-invalid={errors.confirmPassword ? true : undefined}>
                <FieldLabel htmlFor="confirm-password">
                  Xác nhận mật khẩu
                </FieldLabel>
                <Input
                  id="confirm-password"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  aria-required="true"
                  aria-invalid={errors.confirmPassword ? true : undefined}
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
                  {submitting ? 'Đang thiết lập…' : 'Hoàn tất thiết lập'}
                </Button>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
