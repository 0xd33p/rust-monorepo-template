import { Button } from '@0xd33p/ui'
import { useState } from 'react'
import { deleteRole, type PermissionEntry, type Role } from '../api/admin'
import { isUnauthorized } from '../api/client'
import { useProduct } from '../productContext'
import { adminErrorMessage } from './messages'
import { permissionLabel } from './permissionLabels'
import './styles/badges.css'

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
    <li className={isEditing ? 'role-item role-item-editing' : 'role-item'}>
      <div className="role-item-header">
        <div className="role-title">
          <h3>{role.name}</h3>
          <span className="admin-badge role-badge">
            {builtIn ? 'Hệ thống' : 'Tùy chỉnh'}
          </span>
        </div>
        {!builtIn && !confirming && (
          <div className="role-actions">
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

      {role.permissions.length === 0 ? (
        <p className="role-empty">Không có quyền nào.</p>
      ) : (
        <ul className="role-permission-list">
          {role.permissions.map((code) => {
            const description =
              permissions.find((permission) => permission.code === code)
                ?.description ?? code
            return (
              <li key={code} className="permission-chip">
                {permissionLabel(code, description, permissionLabels)}
                <code>{code}</code>
              </li>
            )
          })}
        </ul>
      )}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {confirming && (
        <div className="role-actions">
          <span className="confirm-label">Xóa vai trò này?</span>
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={handleDelete}
            loading={deleting}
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
    </li>
  )
}
