import { useState } from 'react'
import type { PermissionEntry, Role } from '../api/admin'
import PermissionList from './PermissionList'
import RoleForm from './RoleForm'
import RoleList from './RoleList'
import UserAssignment from './UserAssignment'
import './styles/layout.css'
import './styles/roles.css'
import './styles/users.css'

interface AdminScreenProps {
  initialPermissions: PermissionEntry[]
  initialRoles: Role[]
  onSessionExpired: () => void
}

export default function AdminScreen({
  initialPermissions,
  initialRoles,
  onSessionExpired,
}: AdminScreenProps) {
  const [roles, setRoles] = useState(initialRoles)
  const [editingRole, setEditingRole] = useState<Role | null>(null)

  function handleSaved(role: Role) {
    setRoles((current) =>
      current.some((item) => item.id === role.id)
        ? current.map((item) => (item.id === role.id ? role : item))
        : [...current, role],
    )
    setEditingRole(null)
  }

  function handleDeleted(id: string) {
    setRoles((current) => current.filter((role) => role.id !== id))
    setEditingRole((current) => (current?.id === id ? null : current))
  }

  return (
    <main className="admin-main">
      <div className="admin-layout">
        <RoleForm
          key={editingRole?.id ?? 'create'}
          permissions={initialPermissions}
          editingRole={editingRole}
          onSaved={handleSaved}
          onCancelEdit={() => setEditingRole(null)}
          onSessionExpired={onSessionExpired}
        />
        <div className="admin-stack">
          <RoleList
            roles={roles}
            editingRoleId={editingRole?.id ?? null}
            onEdit={setEditingRole}
            onDeleted={handleDeleted}
            onSessionExpired={onSessionExpired}
          />
          <UserAssignment
            roles={roles}
            onSessionExpired={onSessionExpired}
          />
          <PermissionList permissions={initialPermissions} />
        </div>
      </div>
    </main>
  )
}
