import { ApiError } from '../api/client'
import { genericApiErrorMessage } from '../api/messages'

export type ErrorField =
  | 'email'
  | 'password'
  | 'token'
  | 'current_password'
  | 'new_password'

export interface UiError {
  message: string
  field?: ErrorField
}

export const INVALID_RESET_TOKEN_MESSAGE =
  'Liên kết đặt lại mật khẩu không hợp lệ, đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu email mới.'

export const RESET_PASSWORD_SUCCESS_MESSAGE =
  'Mật khẩu đã được đặt lại. Vui lòng đăng nhập bằng mật khẩu mới.'

export const INVALID_VERIFICATION_LINK_MESSAGE =
  'Liên kết xác minh email không hợp lệ, đã hết hạn hoặc đã được sử dụng.'

export const VERIFICATION_SUCCESS_MESSAGE = 'Email của bạn đã được xác minh.'

export const VERIFICATION_NOTICE_LABEL = 'Xác minh email'

export const VERIFICATION_NOTICE_MESSAGE =
  'Email của bạn chưa được xác minh. Vui lòng kiểm tra hộp thư và xác minh email.'

export const RESEND_VERIFICATION_LABEL = 'Gửi lại email xác minh'

export const RESEND_VERIFICATION_SENDING_LABEL = 'Đang gửi…'

export const RESEND_VERIFICATION_SENT_MESSAGE =
  'Đã gửi lại email xác minh. Vui lòng kiểm tra hộp thư của bạn.'

export const RESEND_VERIFICATION_UNAVAILABLE_MESSAGE =
  'Chức năng gửi email xác minh chưa được cấu hình. Vui lòng liên hệ quản trị viên.'

export const RESEND_VERIFICATION_ERROR_MESSAGE =
  'Không thể gửi lại email xác minh. Vui lòng thử lại.'

export const INVALID_CURRENT_PASSWORD_MESSAGE =
  'Mật khẩu hiện tại không đúng. Vui lòng thử lại.'

export const CHANGE_PASSWORD_SUCCESS_MESSAGE =
  'Mật khẩu đã được đổi. Các phiên đăng nhập khác đã được đăng xuất. Vui lòng sử dụng mật khẩu mới trên các thiết bị khác.'

const INVALID_PASSWORD_MESSAGE =
  'Mật khẩu cần từ 15 đến 128 ký tự và không nằm trong danh sách mật khẩu phổ biến.'

function isErrorField(value: string | undefined): value is ErrorField {
  return (
    value === 'email' ||
    value === 'password' ||
    value === 'token' ||
    value === 'current_password' ||
    value === 'new_password'
  )
}

export function resetPasswordErrorMessage(error: unknown): UiError {
  if (error instanceof ApiError && error.code === 'invalid_reset_token') {
    return { field: 'token', message: INVALID_RESET_TOKEN_MESSAGE }
  }
  if (
    error instanceof ApiError &&
    error.code === 'validation_error' &&
    error.field === 'new_password'
  ) {
    return { field: 'new_password', message: INVALID_PASSWORD_MESSAGE }
  }
  return authErrorMessage(error)
}

export function verifyEmailErrorMessage(error: unknown): UiError {
  if (error instanceof ApiError && error.code === 'invalid_verification_token') {
    return { field: 'token', message: INVALID_VERIFICATION_LINK_MESSAGE }
  }
  if (
    error instanceof ApiError &&
    error.code === 'validation_error' &&
    error.field === 'token'
  ) {
    return { field: 'token', message: INVALID_VERIFICATION_LINK_MESSAGE }
  }
  return authErrorMessage(error)
}

export function resendVerificationErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'service_unavailable') {
    return RESEND_VERIFICATION_UNAVAILABLE_MESSAGE
  }
  return RESEND_VERIFICATION_ERROR_MESSAGE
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
    case 'invalid_current_password':
      return {
        field: 'current_password',
        message: INVALID_CURRENT_PASSWORD_MESSAGE,
      }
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
      if (field === 'password' || field === 'new_password') {
        return {
          field,
          message: INVALID_PASSWORD_MESSAGE,
        }
      }
      if (field === 'current_password') {
        return {
          field: 'current_password',
          message: INVALID_CURRENT_PASSWORD_MESSAGE,
        }
      }
      return { message: 'Thông tin nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.' }
    default:
      return { message: genericApiErrorMessage(error) }
  }
}

export const changePasswordErrorMessage = authErrorMessage
