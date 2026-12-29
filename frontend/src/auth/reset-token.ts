import { tokenFromHash } from './token'

export function resetTokenFromHash(hash: string): string | null {
  return tokenFromHash(hash)
}
