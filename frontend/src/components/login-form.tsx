import type { FormEvent } from 'react'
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
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { AuthFieldError, AuthFormError, AuthNotice } from '@/auth/auth-ui'

export interface LoginFormProps {
  description: string
  notice?: string
  email: string
  password: string
  emailError?: string
  passwordError?: string
  formError?: string
  submitting: boolean
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onSwitchMode: () => void
}

export function LoginForm({
  description,
  notice,
  email,
  password,
  emailError,
  passwordError,
  formError,
  submitting,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onSwitchMode,
}: LoginFormProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle
          id="auth-title"
          role="heading"
          aria-level={1}
        >
          Đăng nhập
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
              <div className="flex items-center">
                <FieldLabel htmlFor="password">Mật khẩu</FieldLabel>
                <Link
                  to="/forgot-password"
                  className="ml-auto inline-block text-sm underline-offset-4 hover:underline"
                >
                  Quên mật khẩu?
                </Link>
              </div>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                aria-required="true"
                aria-invalid={passwordError ? true : undefined}
                aria-describedby={
                  passwordError ? 'password-error' : undefined
                }
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
              />
              {passwordError && (
                <AuthFieldError id="password-error">
                  {passwordError}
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
                {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
              </Button>
              <FieldDescription className="text-center">
                Chưa có tài khoản?{' '}
                <Button
                  type="button"
                  variant="link"
                  className="h-auto p-0 align-baseline text-sm"
                  onClick={onSwitchMode}
                  disabled={submitting}
                >
                  Đăng ký
                </Button>
              </FieldDescription>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
