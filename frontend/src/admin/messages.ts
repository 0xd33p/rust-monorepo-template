import { ApiError } from '../api/client'
import { genericApiErrorMessage } from '../api/messages'

export type AdminErrorField = 'name' | 'permissions' | 'email' | 'role_ids'

export interface AdminUiError {
  message: string
  field?: AdminErrorField
}

const PERMISSION_LABELS: Record<string, string> = {
  'monitoring:read': 'Xem giám sát',
  'notes:create': 'Tạo ghi chú',
  'notes:read': 'Xem ghi chú',
  'notes:update': 'Sửa ghi chú',
  'notes:delete': 'Xóa ghi chú',
  'roles:manage': 'Quản lý vai trò và quyền',
}

function isAdminField(value: string | undefined): value is AdminErrorField {
  return (
    value === 'name' ||
    value === 'permissions' ||
    value === 'email' ||
    value === 'role_ids'
  )
}

export function permissionLabel(code: string, fallback: string): string {
  return PERMISSION_LABELS[code] ?? fallback
}

export function adminLoginErrorMessage(error: unknown): string {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  switch (code) {
    case 'invalid_credentials':
      return 'Email hoặc mật khẩu không đúng. Vui lòng thử lại.'
    case 'forbidden':
      return 'Tài khoản này không có quyền truy cập khu vực quản trị.'
    case 'rate_limited':
      return 'Bạn đã thử quá nhiều lần. Vui lòng đợi một lúc rồi thử lại.'
    default:
      return genericApiErrorMessage(error)
  }
}

export function adminErrorMessage(error: unknown): AdminUiError {
  const code = error instanceof ApiError ? error.code : 'unknown_error'
  const field =
    error instanceof ApiError && isAdminField(error.field)
      ? error.field
      : undefined

  switch (code) {
    case 'validation_error':
      if (field === 'name') {
        return {
          field: 'name',
          message:
            'Tên vai trò cần từ 1 đến 64 ký tự sau khi bỏ khoảng trắng đầu và cuối.',
        }
      }
      if (field === 'permissions') {
        return {
          field: 'permissions',
          message: 'Danh sách quyền không hợp lệ. Vui lòng chọn lại.',
        }
      }
      if (field === 'email') {
        return {
          field: 'email',
          message: 'Vui lòng nhập email cần tìm.',
        }
      }
      if (field === 'role_ids') {
        return {
          field: 'role_ids',
          message: 'Danh sách vai trò không hợp lệ. Vui lòng chọn lại.',
        }
      }
      return { message: 'Thông tin vai trò chưa hợp lệ. Vui lòng kiểm tra lại.' }
    case 'role_name_taken':
      return { field: 'name', message: 'Tên vai trò này đã được sử dụng.' }
    case 'builtin_role_immutable':
      return { message: 'Vai trò hệ thống không thể chỉnh sửa hoặc xóa.' }
    case 'role_in_use':
      return {
        message: 'Không thể xóa vai trò đang được gán cho người dùng.',
      }
    case 'last_admin_required':
      return {
        message:
          'Không thể bỏ quyền roles:manage khỏi người dùng cuối cùng có quyền này.',
      }
    case 'protected_owner':
      return {
        message:
          'Không thể xóa quyền quản trị hoặc xóa tài khoản chủ sở hữu được bảo vệ.',
      }
    case 'forbidden':
      return { message: 'Bạn không có quyền quản lý vai trò.' }
    case 'not_found':
      return {
        message: 'Vai trò hoặc người dùng này không tồn tại hoặc đã bị xóa.',
      }
    default:
      return { message: genericApiErrorMessage(error) }
  }
}
