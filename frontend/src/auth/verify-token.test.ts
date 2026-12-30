import { expect, test } from 'bun:test'
import { verifyTokenFromHash } from './verify-token'

test('verification token parsing accepts email fragment tokens and rejects missing or malformed ones', () => {
  const token = 'B'.repeat(43)
  expect(verifyTokenFromHash(`#token=${token}`)).toBe(token)
  expect(verifyTokenFromHash(`#extra=1&token=${token}`)).toBe(token)

  for (const hash of [
    '',
    '#',
    '#token=',
    '#token=short',
    `#token=${'B'.repeat(42)}`,
    `#token=${'B'.repeat(42)}!`,
    '#other=value',
  ]) {
    expect(verifyTokenFromHash(hash)).toBeNull()
  }
})
