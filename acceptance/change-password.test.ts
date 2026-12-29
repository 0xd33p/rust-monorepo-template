import { expect, test } from 'bun:test'
import { ApiError } from '../frontend/src/api/client'
import {
  changePasswordErrorMessage,
  INVALID_CURRENT_PASSWORD_MESSAGE,
} from '../frontend/src/auth/messages'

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
