import { useState } from 'react'
import type { PermissionEntry, Role } from '../api/admin'
import PermissionList from './PermissionList'
import RoleForm from './RoleForm'
import RoleList from './RoleList'
import './styles/layout.css'
import './styles/roles.css'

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
    <main className="admin-main">
      <div className="admin-page">
        <div className="panel-heading admin-page-heading">
          <p className="eyebrow">Quản trị phân quyền</p>
          <h1>Vai trò &amp; quyền</h1>
          <p className="lede">
            Tạo vai trò tùy chỉnh và chọn các quyền được phép sử dụng.
          </p>
        </div>
        <div className="admin-layout">
          <RoleForm
            key={editingRole?.id ?? 'create'}
            permissions={permissions}
            editingRole={editingRole}
            onSaved={handleSaved}
            onCancelEdit={() => setEditingRole(null)}
            onSessionExpired={onSessionExpired}
          />
          <div className="admin-stack">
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
    </main>
  )
}
