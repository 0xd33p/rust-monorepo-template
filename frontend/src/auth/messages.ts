import { ApiError } from '../api/client'

export type ErrorField = 'email' | 'password'

export const SESSION_EXPIRED_MESSAGE =
  'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'

export interface UiError {
  message: string
  field?: ErrorField
}

function isErrorField(value: string | undefined): value is ErrorField {
  return value === 'email' || value === 'password'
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
    case 'bad_request':
      return { message: 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng thử lại.' }
    case 'csrf_failed':
      return {
        message:
          'Yêu cầu không thể xác minh. Vui lòng tải lại trang và thử lại.',
      }
    case 'unauthorized':
      return { message: SESSION_EXPIRED_MESSAGE }
    case 'internal_error':
      return { message: 'Máy chủ gặp sự cố. Vui lòng thử lại.' }
    case 'service_unavailable':
      return { message: 'Dịch vụ tạm thời chưa sẵn sàng. Vui lòng thử lại sau.' }
    case 'network_error':
      return {
        message: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
      }
    default:
      return { message: 'Đã xảy ra lỗi. Vui lòng thử lại.' }
  }
}
