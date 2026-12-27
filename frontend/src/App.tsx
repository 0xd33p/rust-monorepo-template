import { useState } from 'react'
import { fetchCurrentUser, type User } from './api/auth'
import AuthScreen from './auth/AuthScreen'
import { authErrorMessage } from './auth/messages'
import type { SessionState } from './auth/session'
import SessionErrorScreen from './auth/SessionErrorScreen'
import SignedInShell from './auth/SignedInShell'
import './App.css'

interface AppProps {
  initialSession: SessionState
}

export default function App({ initialSession }: AppProps) {
  const [session, setSession] = useState<SessionState>(initialSession)

  function handleAuthenticated(user: User) {
    setSession({ status: 'signed_in', user })
  }

  function handleSignedOut() {
    setSession({ status: 'signed_out' })
  }

  async function handleRetry() {
    if (session.status !== 'error' || session.retrying) {
      return
    }

    setSession({ ...session, retrying: true })
    try {
      const user = await fetchCurrentUser()
      setSession(
        user === null
          ? { status: 'signed_out' }
          : { status: 'signed_in', user },
      )
    } catch (error) {
      setSession({
        status: 'error',
        message: authErrorMessage(error).message,
        retrying: false,
      })
    }
  }

  if (session.status === 'signed_in') {
    return <SignedInShell user={session.user} onSignedOut={handleSignedOut} />
  }

  if (session.status === 'signed_out') {
    return <AuthScreen onAuthenticated={handleAuthenticated} />
  }

  return (
    <SessionErrorScreen
      message={session.message}
      retrying={session.retrying}
      onRetry={handleRetry}
    />
  )
}
