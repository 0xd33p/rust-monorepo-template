import { useState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { deleteRole, type PermissionEntry, type Role } from '../api/admin'
import { isUnauthorized } from '../api/client'
import { useProduct } from '../productContext'
import { adminErrorMessage } from './messages'
import { permissionLabel } from './permissionLabels'

interface RoleItemProps {
  permissions: PermissionEntry[]
  role: Role
  isEditing: boolean
  onEdit: (role: Role) => void
  onDeleted: (id: string) => void
  onSessionExpired: () => void
}

export default function RoleItem({
  permissions,
  role,
  isEditing,
  onEdit,
  onDeleted,
  onSessionExpired,
}: RoleItemProps) {
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { permissionLabels } = useProduct()
  const builtIn = role.key !== null

  async function handleDelete() {
    if (deleting) {
      return
    }
    setDeleting(true)
    setError(null)
    try {
      await deleteRole(role.id)
      onDeleted(role.id)
    } catch (failure) {
      if (isUnauthorized(failure)) {
        onSessionExpired()
        return
      }
      setError(adminErrorMessage(failure).message)
      setDeleting(false)
    }
  }

  return (
    <li>
      <Card
        size="sm"
        className={
          isEditing ? 'border border-primary/40 bg-muted/30' : undefined
        }
      >
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="text-base font-medium break-words">
                {role.name}
              </h3>
              <Badge variant={builtIn ? 'secondary' : 'outline'}>
                {builtIn ? 'Hệ thống' : 'Tùy chỉnh'}
              </Badge>
            </div>
            {!builtIn && !confirming && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onEdit(role)}
                  disabled={deleting}
                >
                  Sửa
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setConfirming(true)
                    setError(null)
                  }}
                  disabled={deleting}
                >
                  Xóa
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {role.permissions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Không có quyền nào.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {role.permissions.map((code) => {
                const description =
                  permissions.find((permission) => permission.code === code)
                    ?.description ?? code
                return (
                  <li key={code}>
                    <Badge
                      variant="outline"
                      className="h-auto max-w-full flex-wrap justify-start gap-1.5 px-2.5 py-1 font-normal whitespace-normal"
                    >
                      <span>
                        {permissionLabel(code, description, permissionLabels)}
                      </span>
                      <code className="text-xs text-muted-foreground">
                        {code}
                      </code>
                    </Badge>
                  </li>
                )
              })}
            </ul>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {confirming && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-destructive">
                Xóa vai trò này?
              </span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleDelete}
                disabled={deleting}
                aria-busy={deleting ? true : undefined}
              >
                {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setConfirming(false)
                  setError(null)
                }}
                disabled={deleting}
              >
                Hủy
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </li>
  )
}
