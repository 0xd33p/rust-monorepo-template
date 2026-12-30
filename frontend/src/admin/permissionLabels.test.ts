import { expect, test } from 'bun:test'
import { permissionLabel } from './permissionLabels'

test('permission labels use template then product values with description fallback', () => {
  const productLabels = {
    'sample:read': 'Xem mẫu',
    'sample:custom': 'Quyền tùy chỉnh',
    'monitoring:read': 'Không được ghi đè',
  }

  expect(permissionLabel('monitoring:read', 'description', productLabels)).toBe(
    'Xem giám sát',
  )
  expect(permissionLabel('roles:manage', 'description', productLabels)).toBe(
    'Quản lý vai trò và quyền',
  )
  expect(permissionLabel('sample:read', 'description', productLabels)).toBe(
    'Xem mẫu',
  )
  expect(permissionLabel('sample:custom', 'description', productLabels)).toBe(
    'Quyền tùy chỉnh',
  )
  expect(permissionLabel('unknown:code', 'Mô tả quyền', productLabels)).toBe(
    'Mô tả quyền',
  )
})
