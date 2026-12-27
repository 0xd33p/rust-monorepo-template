import { useState } from 'react'
import type { User } from './api/auth'
import { SESSION_EXPIRED_MESSAGE } from './api/messages'
import AuthScreen from './auth/AuthScreen'
import SessionErrorScreen from './auth/SessionErrorScreen'
import { loadSignedInSession } from './auth/session'
import SignedInShell from './auth/SignedInShell'
import { loadInitialState, type AppState } from './bootstrap'
import SetupScreen from './setup/SetupScreen'
import './App.css'

interface AppProps {
  initialState: AppState
}

export default function App({ initialState }: AppProps) {
  const [state, setState] = useState<AppState>(initialState)

  async function handleAuthenticated(user: User) {
    setState(await loadSignedInSession(user))
  }

  function handleSignedOut() {
    setState({ status: 'signed_out' })
  }

  function handleSessionExpired() {
    setState({ status: 'signed_out', notice: SESSION_EXPIRED_MESSAGE })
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
    setState(
      next.status === 'error' ? { ...next, retrying: false } : next,
    )
  }

  if (state.status === 'setup') {
    return (
      <SetupScreen
        tokenConfigured={state.tokenConfigured}
        onAuthenticated={handleAuthenticated}
        onSetupCompleted={handleSetupCompleted}
      />
    )
  }

  if (state.status === 'signed_in') {
    return (
      <SignedInShell
        user={state.user}
        initialNotes={state.notes}
        onSignedOut={handleSignedOut}
        onSessionExpired={handleSessionExpired}
      />
    )
  }

  if (state.status === 'signed_out') {
    return (
      <AuthScreen
        notice={state.notice}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  return (
    <SessionErrorScreen
      message={state.message}
      retrying={state.retrying}
      onRetry={handleRetry}
    />
  )
}
