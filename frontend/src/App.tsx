import { useState } from 'react'
import { fetchNotes } from './api/notes'
import type { User } from './api/auth'
import { isUnauthorized } from './api/client'
import AuthScreen from './auth/AuthScreen'
import { authErrorMessage, SESSION_EXPIRED_MESSAGE } from './auth/messages'
import { loadInitialSession, type SessionState } from './auth/session'
import SessionErrorScreen from './auth/SessionErrorScreen'
import SignedInShell from './auth/SignedInShell'
import './App.css'

interface AppProps {
  initialSession: SessionState
}

export default function App({ initialSession }: AppProps) {
  const [session, setSession] = useState<SessionState>(initialSession)

  async function handleAuthenticated(user: User) {
    try {
      const notes = await fetchNotes()
      setSession({ status: 'signed_in', user, notes })
    } catch (error) {
      if (isUnauthorized(error)) {
        setSession({
          status: 'signed_out',
          notice: SESSION_EXPIRED_MESSAGE,
        })
        return
      }
      setSession({
        status: 'error',
        message: authErrorMessage(error).message,
        retrying: false,
      })
    }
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
