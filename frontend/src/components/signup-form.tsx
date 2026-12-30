import type { FormEvent } from 'react'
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
import PasswordRequirements from '@/auth/PasswordRequirements'
import { AuthFieldError, AuthFormError, AuthNotice } from '@/auth/auth-ui'

export interface SignupFormProps {
  description: string
  notice?: string
  email: string
  password: string
  confirmPassword: string
  emailError?: string
  passwordError?: string
  confirmPasswordError?: string
  formError?: string
  submitting: boolean
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onConfirmPasswordChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onSwitchMode: () => void
}

export function SignupForm({
  description,
  notice,
  email,
  password,
  confirmPassword,
  emailError,
  passwordError,
  confirmPasswordError,
  formError,
  submitting,
  onEmailChange,
  onPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
  onSwitchMode,
}: SignupFormProps) {
  const passwordDescribedBy = passwordError
    ? 'password-requirements password-error'
    : 'password-requirements'

  return (
    <Card>
      <CardHeader>
        <CardTitle
          id="auth-title"
          role="heading"
          aria-level={1}
        >
          Đăng ký
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {notice && <AuthNotice>{notice}</AuthNotice>}
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            {formError && <AuthFormError>{formError}</AuthFormError>}
            <Field data-invalid={emailError ? true : undefined}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                aria-required="true"
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? 'email-error' : undefined}
                value={email}
                onChange={(event) => onEmailChange(event.target.value)}
              />
              {emailError && (
                <AuthFieldError id="email-error">{emailError}</AuthFieldError>
              )}
            </Field>
            <Field data-invalid={passwordError ? true : undefined}>
              <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                aria-required="true"
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={passwordDescribedBy}
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
              />
              {passwordError && (
                <AuthFieldError id="password-error">
                  {passwordError}
                </AuthFieldError>
              )}
              <PasswordRequirements id="password-requirements" />
            </Field>
            <Field data-invalid={confirmPasswordError ? true : undefined}>
              <FieldLabel htmlFor="confirm-password">
                Xác nhận mật khẩu
              </FieldLabel>
              <Input
                id="confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                aria-required="true"
                aria-invalid={confirmPasswordError ? true : undefined}
                aria-describedby={
                  confirmPasswordError ? 'confirm-password-error' : undefined
                }
                value={confirmPassword}
                onChange={(event) =>
                  onConfirmPasswordChange(event.target.value)
                }
              />
              {confirmPasswordError && (
                <AuthFieldError id="confirm-password-error">
                  {confirmPasswordError}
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
                {submitting ? 'Đang đăng ký…' : 'Đăng ký'}
              </Button>
              <FieldDescription className="text-center">
                Đã có tài khoản?{' '}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 align-baseline text-sm"
                  onClick={onSwitchMode}
                  disabled={submitting}
                >
                  Đăng nhập
                </Button>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
