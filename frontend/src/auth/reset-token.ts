const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43,}$/

export function resetTokenFromHash(hash: string): string | null {
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash
  if (fragment === '') {
    return null
  }
  const token = new URLSearchParams(fragment).get('token')
  if (token === null || !TOKEN_PATTERN.test(token)) {
    return null
  }
  return token
}
