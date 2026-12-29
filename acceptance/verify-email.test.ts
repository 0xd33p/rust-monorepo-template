import { expect, test } from 'bun:test'
import { parseUser, parseUserSummary, type User } from '../frontend/src/api/auth'
import { ApiError } from '../frontend/src/api/client'
import {
  INVALID_VERIFICATION_LINK_MESSAGE,
  VERIFICATION_SUCCESS_MESSAGE,
  verifyEmailErrorMessage,
} from '../frontend/src/auth/messages'
import { verifyAndRefreshUser } from '../frontend/src/auth/verify-email'
import { verifyTokenFromHash } from '../frontend/src/auth/verify-token'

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

test('verification error mapping renders Vietnamese invalid-link and generic messages', () => {
  expect(
    verifyEmailErrorMessage(
      new ApiError(400, 'invalid_verification_token', 'token'),
    ),
  ).toEqual({
    field: 'token',
    message: INVALID_VERIFICATION_LINK_MESSAGE,
  })
  expect(
    verifyEmailErrorMessage(new ApiError(422, 'validation_error', 'token')),
  ).toEqual({
    field: 'token',
    message: INVALID_VERIFICATION_LINK_MESSAGE,
  })
  expect(
    verifyEmailErrorMessage(new ApiError(429, 'rate_limited')),
  ).toEqual({
    message: 'Bạn đã thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.',
  })
  expect(verifyEmailErrorMessage(new ApiError(500, 'internal_error'))).toEqual(
    { message: 'Máy chủ gặp sự cố. Vui lòng thử lại.' },
  )
  expect(INVALID_VERIFICATION_LINK_MESSAGE).toBe(
    'Liên kết xác minh email không hợp lệ, đã hết hạn hoặc đã được sử dụng.',
  )
  expect(VERIFICATION_SUCCESS_MESSAGE).toBe(
    'Email của bạn đã được xác minh.',
  )
})

test('signed-in verification reports success only after refreshing the User', async () => {
  const user: User = {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'verified@example.com',
    created_at: '2026-12-30T00:00:00Z',
    email_verified: true,
    permissions: [],
  }
  let verifiedUser: User | null = null
  let refreshCount = 0
  const success = await verifyAndRefreshUser('token', true, {
    verify: async () => undefined,
    refreshUser: async () => {
      refreshCount += 1
      return user
    },
    onVerified: (value) => {
      verifiedUser = value
    },
  })
  expect(success).toEqual({ status: 'verified_signed_in' })
  expect(refreshCount).toBe(1)
  expect(verifiedUser).toEqual(user)

  let staleCallbackCalled = false
  const refreshFailed = await verifyAndRefreshUser('token', true, {
    verify: async () => undefined,
    refreshUser: async () => {
      throw new ApiError(500, 'internal_error')
    },
    onVerified: () => {
      staleCallbackCalled = true
    },
  })
  expect(refreshFailed).toEqual({
    status: 'error',
    message: 'Máy chủ gặp sự cố. Vui lòng thử lại.',
  })
  expect(staleCallbackCalled).toBe(false)

  const signedOut = await verifyAndRefreshUser('token', true, {
    verify: async () => undefined,
    refreshUser: async () => null,
    onVerified: () => {
      staleCallbackCalled = true
    },
  })
  expect(signedOut).toEqual({ status: 'verified_signed_out' })
  expect(staleCallbackCalled).toBe(false)
})

test('auth user parsers require and expose email_verified', () => {
  const body = {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'person@example.com',
    created_at: '2026-12-30T00:00:00Z',
    email_verified: true,
    permissions: ['notes:read'],
  }
  expect(parseUser(body, 200)).toEqual({
    id: body.id,
    email: body.email,
    created_at: body.created_at,
    email_verified: true,
    permissions: body.permissions,
  })
  expect(parseUserSummary({ ...body, permissions: undefined }, 200)).toEqual({
    id: body.id,
    email: body.email,
    created_at: body.created_at,
    email_verified: true,
    permissions: [],
  })
  const { email_verified: _ignored, ...missing } = body
  expect(() => parseUserSummary(missing, 200)).toThrow()
  expect(() => parseUser(missing, 200)).toThrow()
})
