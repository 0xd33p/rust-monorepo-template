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
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { User } from '../api/auth'
import AuthLayout from '../auth/AuthLayout'
import { AuthFormError, AuthNotice } from '../auth/auth-ui'
import { useProduct } from '../productContext'
import { adminLoginErrorMessage } from './messages'
import { signInAdmin } from './session'

interface AdminLoginScreenProps {
  notice?: string
  onAuthenticated: (user: User) => Promise<void>
}

export default function AdminLoginScreen({
  notice,
  onAuthenticated,
}: AdminLoginScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const product = useProduct()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }
    setSubmitting(true)
    setFormError(null)
    try {
      const user = await signInAdmin({ email, password })
      await onAuthenticated(user)
    } catch (error) {
      setFormError(adminLoginErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      labelledBy="admin-login-title"
      brandLabel="Khu vực quản trị"
    >
      <Card>
        <CardHeader>
          <CardTitle
            id="admin-login-title"
            role="heading"
            aria-level={1}
          >
            Đăng nhập quản trị
          </CardTitle>
          <CardDescription>
            Nhập lại email và mật khẩu để mở khu vực quản trị hệ thống.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {notice && <AuthNotice>{notice}</AuthNotice>}
          <form onSubmit={handleSubmit} noValidate>
            <FieldGroup>
              {formError && <AuthFormError>{formError}</AuthFormError>}
              <Field>
                <FieldLabel htmlFor="admin-email">Email</FieldLabel>
                <Input
                  id="admin-email"
                  name="admin-email"
                  type="email"
                  autoComplete="email"
                  aria-required="true"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="admin-password">Mật khẩu</FieldLabel>
                <Input
                  id="admin-password"
                  name="admin-password"
                  type="password"
                  autoComplete="current-password"
                  aria-required="true"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <Field>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={submitting}
                  aria-busy={submitting ? true : undefined}
                >
                  {submitting
                    ? 'Đang đăng nhập…'
                    : 'Đăng nhập quản trị'}
                </Button>
              </Field>
            </FieldGroup>
          </form>
          <FieldDescription className="text-center">
            <a
              href={product.homePath}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Về {product.name}
            </a>
          </FieldDescription>
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
