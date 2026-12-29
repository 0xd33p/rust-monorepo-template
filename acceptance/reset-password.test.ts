import { expect, test } from 'bun:test'
import { ApiError } from '../frontend/src/api/client'
import { resetPasswordErrorMessage } from '../frontend/src/auth/messages'
import { resetTokenFromHash } from '../frontend/src/auth/reset-token'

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
