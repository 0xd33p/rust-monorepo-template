import { expect, test } from 'bun:test'
import { resetTokenFromHash } from './reset-token'

test('reset token parsing accepts email fragment tokens and rejects missing or malformed ones', () => {
  const token = 'A'.repeat(43)
  expect(resetTokenFromHash(`#token=${token}`)).toBe(token)
  expect(resetTokenFromHash(`#extra=1&token=${token}`)).toBe(token)

  for (const hash of [
    '',
    '#',
    '#token=',
    '#token=short',
    `#token=${'A'.repeat(42)}`,
    `#token=${'A'.repeat(42)}!`,
    '#other=value',
  ]) {
    expect(resetTokenFromHash(hash)).toBeNull()
  }
})
