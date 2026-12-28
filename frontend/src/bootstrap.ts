import { fetchSetupStatus } from './api/setup'
import { authErrorMessage } from './auth/messages'
import { loadSession, type SessionState } from './auth/session'

export type SetupState = {
  status: 'setup'
}

export type AppState = SessionState | SetupState

export async function loadInitialState(): Promise<AppState> {
  try {
    const setup = await fetchSetupStatus()
    if (setup.required) {
      return { status: 'setup' }
    }
    return await loadSession()
  } catch (error) {
    return {
      status: 'error',
      message: authErrorMessage(error).message,
      retrying: false,
    }
  }
}
