import { useState } from 'react'
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router'
import type { User } from './api/auth'
import { SESSION_EXPIRED_MESSAGE } from './api/messages'
import AuthScreen, { type AuthMode } from './auth/AuthScreen'
import ChangePasswordScreen from './auth/ChangePasswordScreen'
import ForgotPasswordScreen from './auth/ForgotPasswordScreen'
import ResetPasswordScreen from './auth/ResetPasswordScreen'
import VerifyEmailScreen from './auth/VerifyEmailScreen'
import { RESET_PASSWORD_SUCCESS_MESSAGE } from './auth/messages'
import { loginPathFor, safeSignedInRedirect } from './auth/next'
import SessionErrorScreen from './auth/SessionErrorScreen'
import { loadInitialState, type AppState } from './bootstrap'
import { useProduct } from './productContext'
import SetupScreen from './setup/SetupScreen'
import SignedInLayout from './layout/SignedInLayout'

interface SessionAppProps {
  initialState: AppState
}

interface AuthRouteProps {
  mode: AuthMode
  notice?: string
  onAuthenticated: (user: User) => Promise<void>
}

function AuthRoute({ mode, notice, onAuthenticated }: AuthRouteProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const target = mode === 'login' ? '/register' : '/login'

  function handleModeChange() {
    navigate(`${target}${location.search}`, { replace: true })
  }

  return (
    <AuthScreen
      key={mode}
      mode={mode}
      notice={notice}
      onAuthenticated={onAuthenticated}
      onModeChange={handleModeChange}
    />
  )
}

export default function SessionApp({ initialState }: SessionAppProps) {
  const [state, setState] = useState<AppState>(initialState)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [forceSignIn, setForceSignIn] = useState(false)
  const product = useProduct()
  const location = useLocation()
  const navigate = useNavigate()

  async function handleAuthenticated(user: User) {
    setNotice(undefined)
    setForceSignIn(false)
    setState({ status: 'signed_in', user })
  }

  function handleSignedOut() {
    setNotice(undefined)
    setForceSignIn(false)
    setState({ status: 'signed_out' })
    navigate('/login', { replace: true })
  }

  function handleSessionExpired() {
    setForceSignIn(false)
    setNotice(SESSION_EXPIRED_MESSAGE)
    setState({ status: 'signed_out' })
    navigate(loginPathFor(location), { replace: true })
  }

  function handleResetSuccess() {
    setNotice(RESET_PASSWORD_SUCCESS_MESSAGE)
    if (state.status === 'signed_in') {
      setForceSignIn(true)
    }
    navigate('/login', { replace: true })
  }

  function handleVerified(user: User) {
    setState({ status: 'signed_in', user })
  }

  async function handleSetupCompleted() {
    setState(await loadInitialState())
  }

  async function handleRetry() {
    if (state.status !== 'error' || state.retrying) {
      return
    }

    setState({ ...state, retrying: true })
    const next = await loadInitialState()
    setState(next.status === 'error' ? { ...next, retrying: false } : next)
  }

  if (state.status === 'error') {
    return (
      <SessionErrorScreen
        message={state.message}
        retrying={state.retrying}
        onRetry={handleRetry}
      />
    )
  }

  if (state.status === 'setup') {
    return (
      <Routes>
        <Route
          path="setup"
          element={
            <SetupScreen
              onAuthenticated={handleAuthenticated}
              onSetupCompleted={handleSetupCompleted}
            />
          }
        />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    )
  }

  if (state.status === 'signed_out') {
    return (
      <Routes>
        <Route
          path="login"
          element={
            <AuthRoute
              mode="login"
              notice={notice}
              onAuthenticated={handleAuthenticated}
            />
          }
        />
        <Route
          path="register"
          element={
            <AuthRoute
              mode="register"
              notice={notice}
              onAuthenticated={handleAuthenticated}
            />
          }
        />
        <Route path="forgot-password" element={<ForgotPasswordScreen />} />
        <Route path="change-password" element={<Navigate to="/login" replace />} />
        <Route
          path="reset-password"
          element={
            <ResetPasswordScreen
              key={location.hash}
              onResetSuccess={handleResetSuccess}
            />
          }
        />
        <Route
          path="verify-email"
          element={
            <VerifyEmailScreen
              key={location.hash}
              signedIn={false}
              onVerified={() => undefined}
            />
          }
        />
        {product.routes.map((route) => (
          <Route
            key={route.path}
            path={route.path.slice(1)}
            element={<Navigate to={loginPathFor(location)} replace />}
          />
        ))}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  return (
    <Routes>
      <Route
        path="reset-password"
        element={
          <ResetPasswordScreen
            key={location.hash}
            onResetSuccess={handleResetSuccess}
          />
        }
      />
      <Route
        path="verify-email"
        element={
          <VerifyEmailScreen
            key={location.hash}
            signedIn
            onVerified={handleVerified}
          />
        }
      />
      {forceSignIn && (
        <>
          <Route
            path="login"
            element={
              <AuthRoute
                mode="login"
                notice={notice}
                onAuthenticated={handleAuthenticated}
              />
            }
          />
          <Route
            path="register"
            element={
              <AuthRoute
                mode="register"
                notice={notice}
                onAuthenticated={handleAuthenticated}
              />
            }
          />
        </>
      )}
      <Route
        element={
          <SignedInLayout
            user={state.user}
            onSignedOut={handleSignedOut}
            onSessionExpired={handleSessionExpired}
          />
        }
      >
        <Route
          path="change-password"
          element={
            <ChangePasswordScreen onSessionExpired={handleSessionExpired} />
          }
        />
        {product.routes.map((route) => {
          const Component = route.component
          return (
            <Route
              key={route.path}
              path={route.path.slice(1)}
              element={
                <Component
                  user={state.user}
                  onSignedOut={handleSignedOut}
                  onSessionExpired={handleSessionExpired}
                />
              }
            />
          )
        })}
      </Route>
      <Route
        path="*"
        element={
          <Navigate
            to={safeSignedInRedirect(
              location.pathname,
              location.search,
              product,
            )}
            replace
          />
        }
      />
    </Routes>
  )
}
