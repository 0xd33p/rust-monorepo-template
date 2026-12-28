import type { Role } from '../api/admin'
import RoleItem from './RoleItem'

interface RoleListProps {
  roles: Role[]
  editingRoleId: string | null
  onEdit: (role: Role) => void
  onDeleted: (id: string) => void
  onSessionExpired: () => void
}

export default function RoleList({
  roles,
  editingRoleId,
  onEdit,
  onDeleted,
  onSessionExpired,
}: RoleListProps) {
  return (
    <section className="admin-panel" aria-labelledby="roles-title">
      <div className="panel-heading">
        <p className="eyebrow">Vai trò</p>
        <h2 id="roles-title">Danh sách vai trò</h2>
      </div>
      <ul className="role-list">
        {roles.map((role) => (
          <RoleItem
            key={role.id}
            role={role}
            isEditing={role.id === editingRoleId}
            onEdit={onEdit}
            onDeleted={onDeleted}
            onSessionExpired={onSessionExpired}
          />
        ))}
      </ul>
    </section>
  )
}
