import { Button, Field, Input } from '@0xd33p/ui'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { forgotPassword } from '../api/auth'
import { useProduct } from '../productContext'
import { isValidEmail } from './email'
import { applyFieldError } from './form-errors'
import { forgotPasswordErrorMessage } from './messages'
import './auth.css'

interface FormErrors {
  email?: string
  form?: string
}

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const product = useProduct()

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
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="forgot-password-title">
        <header className="auth-card-header">
          <p className="eyebrow">{product.name}</p>
          <h1 id="forgot-password-title">Quên mật khẩu</h1>
          <p className="lede">
            Nhập email của bạn để nhận liên kết đặt lại mật khẩu.
          </p>
        </header>

        {sent ? (
          <p className="auth-notice" role="status">
            Nếu email này có tài khoản, chúng tôi đã gửi liên kết đặt lại mật
            khẩu. Vui lòng kiểm tra hộp thư của bạn.
          </p>
        ) : (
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

            <Button type="submit" size="lg" loading={submitting}>
              {submitting ? 'Đang gửi…' : 'Gửi liên kết đặt lại mật khẩu'}
            </Button>
          </form>
        )}

        <p className="auth-switch">
          <Link className="auth-link" to="/login">
            Quay lại đăng nhập
          </Link>
        </p>
      </section>
    </main>
  )
}
