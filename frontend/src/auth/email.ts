function hasWhitespaceOrControl(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (
      /\s/.test(character) ||
      code <= 0x1f ||
      (code >= 0x7f && code <= 0x9f)
    ) {
      return true
    }
  }
  return false
}

export function isValidEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase()
  if (email.length === 0 || [...email].length > 254) {
    return false
  }
  if (hasWhitespaceOrControl(email)) {
    return false
  }
  const parts = email.split('@')
  return parts.length === 2 && parts[0] !== '' && parts[1] !== ''
}
