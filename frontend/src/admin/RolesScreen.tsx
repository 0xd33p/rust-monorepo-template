import { useState } from 'react'
import type { PermissionEntry, Role } from '../api/admin'
import PermissionList from './PermissionList'
import RoleForm from './RoleForm'
import RoleList from './RoleList'

interface RolesScreenProps {
  permissions: PermissionEntry[]
  roles: Role[]
  onRoleSaved: (role: Role) => void
  onRoleDeleted: (id: string) => void
  onSessionExpired: () => void
}

export default function RolesScreen({
  permissions,
  roles,
  onRoleSaved,
  onRoleDeleted,
  onSessionExpired,
}: RolesScreenProps) {
  const [editingRole, setEditingRole] = useState<Role | null>(null)

  function handleSaved(role: Role) {
    onRoleSaved(role)
    setEditingRole(null)
  }

  function handleDeleted(id: string) {
    onRoleDeleted(id)
    setEditingRole((current) => (current?.id === id ? null : current))
  }

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Quản trị phân quyền
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Vai trò &amp; quyền
        </h1>
        <p className="max-w-[52ch] text-base text-muted-foreground">
          Tạo vai trò tùy chỉnh và chọn các quyền được phép sử dụng.
        </p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(290px,390px)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-4">
          <RoleForm
            key={editingRole?.id ?? 'create'}
            permissions={permissions}
            editingRole={editingRole}
            onSaved={handleSaved}
            onCancelEdit={() => setEditingRole(null)}
            onSessionExpired={onSessionExpired}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <RoleList
            permissions={permissions}
            roles={roles}
            editingRoleId={editingRole?.id ?? null}
            onEdit={setEditingRole}
            onDeleted={handleDeleted}
            onSessionExpired={onSessionExpired}
          />
          <PermissionList permissions={permissions} />
        </div>
      </div>
    </div>
  )
}
