import type { User } from '../api/auth'

export type SessionState =
  | { status: 'signed_in'; user: User }
  | { status: 'signed_out' }
  | { status: 'error'; message: string; retrying: boolean }
