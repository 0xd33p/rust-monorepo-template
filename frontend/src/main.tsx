import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { fetchCurrentUser } from './api/auth.ts'
import { authErrorMessage } from './auth/messages.ts'
import type { SessionState } from './auth/session.ts'

async function loadInitialSession(): Promise<SessionState> {
  try {
    const user = await fetchCurrentUser()
    return user === null
      ? { status: 'signed_out' }
      : { status: 'signed_in', user }
  } catch (error) {
    return {
      status: 'error',
      message: authErrorMessage(error).message,
      retrying: false,
    }
  }
}

const initialSession = await loadInitialSession()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialSession={initialSession} />
  </StrictMode>,
)
