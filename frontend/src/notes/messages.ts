import { ApiError } from '../api/client'

export type NoteErrorField = 'title' | 'body'

export interface NoteUiError {
  message: string
  field?: NoteErrorField
}

function isNoteField(value: string | undefined): value is NoteErrorField {
  return value === 'title' || value === 'body'
}

export function noteErrorMessage(error: unknown): NoteUiError {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  const field =
    error instanceof ApiError && isNoteField(error.field)
      ? error.field
      : undefined

  switch (code) {
    case 'validation_error':
      if (field === 'title') {
        return {
          field: 'title',
          message:
            'Tiêu đề cần từ 1 đến 120 ký tự sau khi bỏ khoảng trắng đầu và cuối.',
        }
      }
      if (field === 'body') {
        return {
          field: 'body',
          message: 'Nội dung không được vượt quá 10.000 ký tự.',
        }
      }
      return { message: 'Nội dung ghi chú chưa hợp lệ. Vui lòng kiểm tra lại.' }
    case 'not_found':
      return { message: 'Ghi chú này không tồn tại hoặc đã bị xóa.' }
    case 'bad_request':
      return { message: 'Dữ liệu gửi lên chưa hợp lệ. Vui lòng thử lại.' }
    case 'csrf_failed':
      return {
        message:
          'Yêu cầu không thể xác minh. Vui lòng tải lại trang và thử lại.',
      }
    case 'unauthorized':
      return {
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
      }
    case 'internal_error':
      return { message: 'Máy chủ gặp sự cố. Vui lòng thử lại.' }
    case 'service_unavailable':
      return {
        message: 'Dịch vụ tạm thời chưa sẵn sàng. Vui lòng thử lại sau.',
      }
    case 'network_error':
      return {
        message:
          'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
      }
    default:
      return { message: 'Đã xảy ra lỗi. Vui lòng thử lại.' }
  }
}
