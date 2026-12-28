import { fetchCurrentUser, type User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { SESSION_EXPIRED_MESSAGE } from '../api/messages'
import { fetchNotes, type Note } from '../api/notes'
import { authErrorMessage } from './messages'

export type SessionState =
  | { status: 'signed_in'; user: User; notes: Note[] }
  | { status: 'signed_out'; notice?: string }
  | { status: 'error'; message: string; retrying: boolean }

export async function loadSignedInSession(user: User): Promise<SessionState> {
  try {
    const notes = user.permissions.includes('notes:read') ? await fetchNotes() : []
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

export async function loadSession(): Promise<SessionState> {
  try {
    const user = await fetchCurrentUser()
    if (user === null) {
      return { status: 'signed_out' }
    }
    return await loadSignedInSession(user)
  } catch (error) {
    return {
      status: 'error',
      message: authErrorMessage(error).message,
      retrying: false,
    }
  }
}
