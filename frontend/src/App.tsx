import { useState } from 'react'
import type { User } from './api/auth'
import { SESSION_EXPIRED_MESSAGE } from './api/messages'
import AuthScreen from './auth/AuthScreen'
import SessionErrorScreen from './auth/SessionErrorScreen'
import {
  loadInitialSession,
  loadSignedInSession,
  type SessionState,
} from './auth/session'
import SignedInShell from './auth/SignedInShell'
import './App.css'

interface AppProps {
  initialSession: SessionState
}

export default function App({ initialSession }: AppProps) {
  const [session, setSession] = useState<SessionState>(initialSession)

  async function handleAuthenticated(user: User) {
    setSession(await loadSignedInSession(user))
  }

  function handleSignedOut() {
    setSession({ status: 'signed_out' })
  }

  function handleSessionExpired() {
    setSession({ status: 'signed_out', notice: SESSION_EXPIRED_MESSAGE })
  }

  async function handleRetry() {
    if (session.status !== 'error' || session.retrying) {
      return
    }

    setSession({ ...session, retrying: true })
    const next = await loadInitialSession()
    setSession(
      next.status === 'error' ? { ...next, retrying: false } : next,
    )
  }

  if (session.status === 'signed_in') {
    return (
      <SignedInShell
        user={session.user}
        initialNotes={session.notes}
        onSignedOut={handleSignedOut}
        onSessionExpired={handleSessionExpired}
      />
    )
  }

  if (session.status === 'signed_out') {
    return (
      <AuthScreen
        notice={session.notice}
        onAuthenticated={handleAuthenticated}
      />
    )
  }

  return (
    <SessionErrorScreen
      message={session.message}
      retrying={session.retrying}
      onRetry={handleRetry}
    />
  )
}
