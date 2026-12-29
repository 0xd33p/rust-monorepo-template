import { expect, test } from 'bun:test'
import { ApiError } from '../frontend/src/api/client'
import {
  RESEND_VERIFICATION_ERROR_MESSAGE,
  RESEND_VERIFICATION_SENT_MESSAGE,
  RESEND_VERIFICATION_UNAVAILABLE_MESSAGE,
  VERIFICATION_NOTICE_MESSAGE,
  resendVerificationErrorMessage,
} from '../frontend/src/auth/messages'
import { RESEND_COOLDOWN_MS } from '../frontend/src/auth/verification'

test('resend verification error mapping distinguishes unavailable delivery from generic failures', () => {
  expect(
    resendVerificationErrorMessage(
      new ApiError(503, 'service_unavailable'),
    ),
  ).toBe(RESEND_VERIFICATION_UNAVAILABLE_MESSAGE)
  for (const error of [
    new ApiError(500, 'internal_error'),
    new ApiError(429, 'rate_limited'),
    new ApiError(0, 'network_error'),
    new Error('unexpected'),
  ]) {
    expect(resendVerificationErrorMessage(error)).toBe(
      RESEND_VERIFICATION_ERROR_MESSAGE,
    )
  }
  expect(RESEND_VERIFICATION_UNAVAILABLE_MESSAGE).toBe(
    'Chức năng gửi email xác minh chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
  )
  expect(RESEND_VERIFICATION_ERROR_MESSAGE).toBe(
    'Không thể gửi lại email xác minh. Vui lòng thử lại.',
  )
  expect(VERIFICATION_NOTICE_MESSAGE).toBe(
    'Email của bạn chưa được xác minh. Vui lòng kiểm tra hộp thư và xác minh email.',
  )
  expect(RESEND_VERIFICATION_SENT_MESSAGE).toBe(
    'Đã gửi lại email xác minh. Vui lòng kiểm tra hộp thư của bạn.',
  )
  expect(RESEND_COOLDOWN_MS).toBe(60_000)
})
