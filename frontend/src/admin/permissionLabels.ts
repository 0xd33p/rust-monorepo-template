const templatePermissionLabels: Readonly<Record<string, string>> = {
  'monitoring:read': 'Xem giám sát',
  'roles:manage': 'Quản lý vai trò và quyền',
}

export function permissionLabel(
  code: string,
  fallback: string,
  productLabels: Readonly<Record<string, string>>,
): string {
  if (Object.hasOwn(templatePermissionLabels, code)) {
    return templatePermissionLabels[code]
  }
  if (Object.hasOwn(productLabels, code)) {
    return productLabels[code]
  }
  return fallback
}
