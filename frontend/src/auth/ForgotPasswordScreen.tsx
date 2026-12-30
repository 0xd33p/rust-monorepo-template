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
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { forgotPassword } from '../api/auth'
import AuthLayout from './AuthLayout'
import { AuthFieldError, AuthFormError, AuthNotice } from './auth-ui'
import { isValidEmail } from './email'
import { applyFieldError } from './form-errors'
import { forgotPasswordErrorMessage } from './messages'

interface FormErrors {
  email?: string
  form?: string
}

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (!isValidEmail(email)) {
      setErrors({ email: 'Vui lòng nhập một địa chỉ email hợp lệ.' })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      await forgotPassword({ email })
      setSent(true)
    } catch (error) {
      const mapped = forgotPasswordErrorMessage(error)
      applyFieldError(
        mapped.field,
        mapped.message,
        {
          email: (message) => setErrors({ email: message }),
        },
        (message) => setErrors({ form: message }),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout labelledBy="forgot-password-title">
      <Card>
        <CardHeader>
          <CardTitle
            id="forgot-password-title"
            role="heading"
            aria-level={1}
          >
            Quên mật khẩu
          </CardTitle>
          <CardDescription>
            Nhập email của bạn để nhận liên kết đặt lại mật khẩu.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {sent ? (
            <AuthNotice>
              Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật
              khẩu. Vui lòng kiểm tra hộp thư của bạn.
            </AuthNotice>
          ) : (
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
                    aria-describedby={
                      errors.email ? 'email-error' : undefined
                    }
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                  {errors.email && (
                    <AuthFieldError id="email-error">
                      {errors.email}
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
                      ? 'Đang gửi…'
                      : 'Gửi liên kết đặt lại mật khẩu'}
                  </Button>
                </Field>
              </FieldGroup>
            </form>
          )}
          <FieldDescription className="text-center">
            <Link
              to="/login"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Quay lại đăng nhập
            </Link>
          </FieldDescription>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
