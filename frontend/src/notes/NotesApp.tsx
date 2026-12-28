import { useState } from 'react'
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router'
import type { User } from '../api/auth'
import { SESSION_EXPIRED_MESSAGE } from '../api/messages'
import AuthScreen, { type AuthMode } from '../auth/AuthScreen'
import { loginPathFor, safeNextPath } from '../auth/next'
import SessionErrorScreen from '../auth/SessionErrorScreen'
import { loadSignedInSession } from '../auth/session'
import { loadInitialState, type AppState } from '../bootstrap'
import SetupScreen from '../setup/SetupScreen'
import NotesShell from './NotesShell'

interface NotesAppProps {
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

export default function NotesApp({ initialState }: NotesAppProps) {
  const [state, setState] = useState<AppState>(initialState)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const location = useLocation()
  const navigate = useNavigate()

  async function handleAuthenticated(user: User) {
    const nextState = await loadSignedInSession(user)
    setState(nextState)
    setNotice(undefined)
  }

  function handleSignedOut() {
    setNotice(undefined)
    setState({ status: 'signed_out' })
    navigate('/login', { replace: true })
  }

  function handleSessionExpired() {
    setNotice(SESSION_EXPIRED_MESSAGE)
    setState({ status: 'signed_out' })
    navigate(loginPathFor(location), { replace: true })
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
        <Route
          path="notes"
          element={<Navigate to={loginPathFor(location)} replace />}
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  return (
    <Routes>
      <Route
        path="notes"
        element={
          <NotesShell
            user={state.user}
            initialNotes={state.notes}
            onSignedOut={handleSignedOut}
            onSessionExpired={handleSessionExpired}
          />
        }
      />
      <Route
        path="*"
        element={
          <Navigate to={safeNextPath(location.search) ?? '/notes'} replace />
        }
      />
    </Routes>
  )
}
