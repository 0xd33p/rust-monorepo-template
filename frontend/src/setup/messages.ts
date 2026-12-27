import { ApiError } from '../api/client'
import { genericApiErrorMessage } from '../api/messages'

export type SetupErrorField = 'token' | 'email' | 'password'

export interface SetupUiError {
  message: string
  field?: SetupErrorField
  setupCompleted?: boolean
}

function isSetupField(value: string | undefined): value is SetupErrorField {
  return value === 'token' || value === 'email' || value === 'password'
}

export function setupErrorMessage(error: unknown): SetupUiError {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  const field =
    error instanceof ApiError && isSetupField(error.field)
      ? error.field
      : undefined

  switch (code) {
    case 'invalid_setup_token':
      return {
        field: 'token',
        message: 'Mã thiết lập không đúng. Vui lòng kiểm tra lại.',
      }
    case 'setup_completed':
      return {
        message: 'Hệ thống đã được thiết lập. Vui lòng đăng nhập.',
        setupCompleted: true,
      }
    case 'setup_unavailable':
      return {
        message:
          'Thiết lập chưa khả dụng vì chưa cấu hình mã thiết lập. Vui lòng liên hệ quản trị viên hệ thống.',
      }
    case 'email_taken':
      return { field: 'email', message: 'Email này đã được sử dụng.' }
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
