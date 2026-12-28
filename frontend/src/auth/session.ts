import { fetchCurrentUser, type User } from '../api/auth'
import { authErrorMessage } from './messages'

export type SessionState =
  | { status: 'signed_in'; user: User }
  | { status: 'signed_out'; notice?: string }
  | { status: 'error'; message: string; retrying: boolean }

export async function loadSession(): Promise<SessionState> {
  try {
    const user = await fetchCurrentUser()
    if (user === null) {
      return { status: 'signed_out' }
    }
    return { status: 'signed_in', user }
  } catch (error) {
    return {
      status: 'error',
      message: authErrorMessage(error).message,
      retrying: false,
    }
  }
}
