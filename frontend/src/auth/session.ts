import { fetchCurrentUser, type User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { fetchNotes, type Note } from '../api/notes'
import { authErrorMessage, SESSION_EXPIRED_MESSAGE } from './messages'

export type SessionState =
  | { status: 'signed_in'; user: User; notes: Note[] }
  | { status: 'signed_out'; notice?: string }
  | { status: 'error'; message: string; retrying: boolean }

export async function loadInitialSession(): Promise<SessionState> {
  try {
    const user = await fetchCurrentUser()
    if (user === null) {
      return { status: 'signed_out' }
    }

    const notes = await fetchNotes()
    return { status: 'signed_in', user, notes }
  } catch (error) {
    if (isUnauthorized(error)) {
      return { status: 'signed_out', notice: SESSION_EXPIRED_MESSAGE }
    }
    return {
      status: 'error',
      message: authErrorMessage(error).message,
      retrying: false,
    }
  }
}
