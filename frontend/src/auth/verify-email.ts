import type { User, VerifyEmailInput } from '../api/auth'
import { verifyEmailErrorMessage } from './messages'

export type VerificationOutcome =
  | { status: 'verified_signed_in' }
  | { status: 'verified_signed_out' }
  | { status: 'invalid' }
  | { status: 'error'; message: string }

export interface VerificationDependencies {
  verify: (input: VerifyEmailInput) => Promise<void>
  refreshUser: () => Promise<User | null>
  onVerified: (user: User) => void
}

export async function verifyAndRefreshUser(
  token: string,
  signedIn: boolean,
  {
    verify,
    refreshUser,
    onVerified,
  }: VerificationDependencies,
): Promise<VerificationOutcome> {
  try {
    await verify({ token })
  } catch (error) {
    const mapped = verifyEmailErrorMessage(error)
    if (mapped.field === 'token') {
      return { status: 'invalid' }
    }
    return { status: 'error', message: mapped.message }
  }

  if (!signedIn) {
    return { status: 'verified_signed_out' }
  }

  try {
    const user = await refreshUser()
    if (user === null) {
      return { status: 'verified_signed_out' }
    }
    onVerified(user)
    return { status: 'verified_signed_in' }
  } catch (error) {
    return { status: 'error', message: verifyEmailErrorMessage(error).message }
  }
}
