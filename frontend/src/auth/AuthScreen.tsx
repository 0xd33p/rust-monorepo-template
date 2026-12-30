import { useState, type FormEvent } from 'react'
import { login, register, type User } from '../api/auth'
import { LoginForm } from '../components/login-form'
import { SignupForm } from '../components/signup-form'
import { useProduct } from '../productContext'
import AuthLayout from './AuthLayout'
import {
  applyFieldError,
  PASSWORD_CONFIRMATION_MISMATCH,
} from './form-errors'
import { authErrorMessage } from './messages'

export type AuthMode = 'register' | 'login'

interface AuthScreenProps {
  mode: AuthMode
  notice?: string
  onAuthenticated: (user: User) => Promise<void>
  onModeChange: () => void
}

interface FormErrors {
  email?: string
  password?: string
  confirmPassword?: string
  form?: string
}

export default function AuthScreen({
  mode,
  notice,
  onAuthenticated,
  onModeChange,
}: AuthScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const product = useProduct()
  const isRegister = mode === 'register'

  function switchMode() {
    if (submitting) {
      return
    }
    onModeChange()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) {
      return
    }

    if (isRegister && password !== confirmPassword) {
      setErrors({ confirmPassword: PASSWORD_CONFIRMATION_MISMATCH })
      return
    }

    setSubmitting(true)
    setErrors({})

    try {
      const user = isRegister
        ? await register({ email, password })
        : await login({ email, password })
      await onAuthenticated(user)
    } catch (error) {
      const mapped = authErrorMessage(error)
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

  return (
    <AuthLayout labelledBy="auth-title">
      {isRegister ? (
        <SignupForm
          description={product.authCopy.registerDescription}
          notice={notice}
          email={email}
          password={password}
          confirmPassword={confirmPassword}
          emailError={errors.email}
          passwordError={errors.password}
          confirmPasswordError={errors.confirmPassword}
          formError={errors.form}
          submitting={submitting}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onConfirmPasswordChange={setConfirmPassword}
          onSubmit={handleSubmit}
          onSwitchMode={switchMode}
        />
      ) : (
        <LoginForm
          description={product.authCopy.loginDescription}
          notice={notice}
          email={email}
          password={password}
          emailError={errors.email}
          passwordError={errors.password}
          formError={errors.form}
          submitting={submitting}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onSubmit={handleSubmit}
          onSwitchMode={switchMode}
        />
      )}
    </AuthLayout>
  )
}
