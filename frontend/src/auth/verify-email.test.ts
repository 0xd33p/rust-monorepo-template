import { expect, test } from 'bun:test'
import type { User } from '../api/auth'
import { ApiError } from '../api/client'
import { verifyAndRefreshUser } from './verify-email'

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
