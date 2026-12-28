import { ApiError } from '../../api/client'
import { genericApiErrorMessage } from '../../api/messages'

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
    default:
      return { message: genericApiErrorMessage(error) }
  }
}
