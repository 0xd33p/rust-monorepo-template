import { expect, test } from 'bun:test'
import { ApiError } from '../api/client'
import {
  INVALID_CURRENT_PASSWORD_MESSAGE,
  INVALID_VERIFICATION_LINK_MESSAGE,
  RESEND_VERIFICATION_ERROR_MESSAGE,
  RESEND_VERIFICATION_SENT_MESSAGE,
  RESEND_VERIFICATION_UNAVAILABLE_MESSAGE,
  VERIFICATION_NOTICE_MESSAGE,
  VERIFICATION_SUCCESS_MESSAGE,
  changePasswordErrorMessage,
  resendVerificationErrorMessage,
  resetPasswordErrorMessage,
  verifyEmailErrorMessage,
} from './messages'
import { RESEND_COOLDOWN_MS } from './verification'

test('change error mapping renders Vietnamese current and new password messages', () => {
  expect(
    changePasswordErrorMessage(
      new ApiError(400, 'invalid_current_password', 'current_password'),
    ),
  ).toEqual({
    field: 'current_password',
    message: INVALID_CURRENT_PASSWORD_MESSAGE,
  })
  expect(INVALID_CURRENT_PASSWORD_MESSAGE).toBe(
    'Mật khẩu hiện tại không đúng. Vui lòng thử lại.',
  )
  expect(
    changePasswordErrorMessage(
      new ApiError(422, 'validation_error', 'new_password'),
    ),
  ).toEqual({
    field: 'new_password',
    message:
      'Mật khẩu cần từ 15 đến 128 ký tự và không nằm trong danh sách mật khẩu phổ biến.',
  })
  expect(changePasswordErrorMessage(new ApiError(429, 'rate_limited'))).toEqual({
    message: 'Bạn đã thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.',
  })
  expect(changePasswordErrorMessage(new ApiError(401, 'unauthorized'))).toEqual(
    {
      message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
    },
  )
  expect(changePasswordErrorMessage(new ApiError(500, 'internal_error'))).toEqual(
    { message: 'Máy chủ gặp sự cố. Vui lòng thử lại.' },
  )
})

test('reset error mapping renders Vietnamese token and new-password messages', () => {
  expect(
    resetPasswordErrorMessage(new ApiError(400, 'invalid_reset_token', 'token')),
  ).toEqual({
    field: 'token',
    message:
      'Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu email mới.',
  })
  expect(
    resetPasswordErrorMessage(
      new ApiError(422, 'validation_error', 'new_password'),
    ),
  ).toEqual({
    field: 'new_password',
    message:
      'Mật khẩu cần từ 15 đến 128 ký tự và không nằm trong danh sách mật khẩu phổ biến.',
  })
  expect(resetPasswordErrorMessage(new ApiError(429, 'rate_limited'))).toEqual({
    message: 'Bạn đã thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.',
  })
  expect(resetPasswordErrorMessage(new ApiError(500, 'internal_error'))).toEqual(
    { message: 'Máy chủ gặp sự cố. Vui lòng thử lại.' },
  )
})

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
