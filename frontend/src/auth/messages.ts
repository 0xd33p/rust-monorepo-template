import { ApiError } from '../api/client'
import { genericApiErrorMessage } from '../api/messages'

export type ErrorField = 'email' | 'password'

export interface UiError {
  message: string
  field?: ErrorField
}

function isErrorField(value: string | undefined): value is ErrorField {
  return value === 'email' || value === 'password'
}

export function forgotPasswordErrorMessage(error: unknown): UiError {
  if (error instanceof ApiError && error.code === 'service_unavailable') {
    return {
      message:
        'Chức năng gửi email đặt lại mật khẩu chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
    }
  }
  return authErrorMessage(error)
}

export function authErrorMessage(error: unknown): UiError {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  const field =
    error instanceof ApiError && isErrorField(error.field)
      ? error.field
      : undefined

  switch (code) {
    case 'email_taken':
      return { field: 'email', message: 'Email này đã được sử dụng.' }
    case 'invalid_credentials':
      return { message: 'Email hoặc mật khẩu không đúng. Vui lòng thử lại.' }
    case 'rate_limited':
      return {
        message:
          'Bạn đã thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.',
      }
    case 'validation_error':
      if (field === 'email') {
        return {
          field: 'email',
          message: 'Vui lòng nhập một địa chỉ email hợp lệ.',
        }
      }
      if (field === 'password') {
        return {
          field: 'password',
          message:
            'Mật khẩu cần từ 15 đến 128 ký tự và không nằm trong danh sách mật khẩu phổ biến.',
        }
      }
      return { message: 'Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.' }
    default:
      return { message: genericApiErrorMessage(error) }
  }
}
