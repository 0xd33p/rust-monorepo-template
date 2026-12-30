import { useState } from 'react'
import { logout } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { authErrorMessage } from '../auth/messages'

export interface SignOutOptions {
  onSignedOut: () => void
  onSessionExpired: () => void
}

export interface SignOutState {
  signingOut: boolean
  error: string | null
  signOut: () => Promise<void>
}

export function useSignOut({
  onSignedOut,
  onSessionExpired,
}: SignOutOptions): SignOutState {
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signOut() {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    setError(null)
    try {
      await logout()
      onSignedOut()
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(authErrorMessage(failure).message)
      setSigningOut(false)
    }
  }

  return { signingOut, error, signOut }
}
