import { ApiError } from '../api/client'
import { genericApiErrorMessage } from '../api/messages'

export function monitoringErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  if (code === 'forbidden') {
    return 'Bạn không có quyền xem giám sát.'
  }
  return genericApiErrorMessage(error)
}
