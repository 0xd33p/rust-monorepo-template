import { ApiError } from './client'

export const SESSION_EXPIRED_MESSAGE =
  'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'

const GENERIC_MESSAGES: Record<string, string> = {
  bad_request: 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng thử lại.',
  method_not_allowed: 'Phương thức yêu cầu không được hỗ trợ.',
  csrf_failed:
    'Yêu cầu không thể xác minh. Vui lòng tải lại trang và thử lại.',
  unauthorized: SESSION_EXPIRED_MESSAGE,
  internal_error: 'Máy chủ gặp sự cố. Vui lòng thử lại.',
  service_unavailable: 'Dịch vụ tạm thời chưa sẵn sàng. Vui lòng thử lại sau.',
  network_error:
    'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
}

export function genericApiErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  return GENERIC_MESSAGES[code] ?? 'Đã xảy ra lỗi. Vui lòng thử lại.'
}
