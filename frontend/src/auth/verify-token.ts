import { tokenFromHash } from './token'

export function verifyTokenFromHash(hash: string): string | null {
  return tokenFromHash(hash)
}
