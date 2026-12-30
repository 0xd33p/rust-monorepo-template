import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import type { PermissionEntry, Role } from '../api/admin'
import RoleItem from './RoleItem'

interface RoleListProps {
  permissions: PermissionEntry[]
  roles: Role[]
  editingRoleId: string | null
  onEdit: (role: Role) => void
  onDeleted: (id: string) => void
  onSessionExpired: () => void
}

export default function RoleList({
  permissions,
  roles,
  editingRoleId,
  onEdit,
  onDeleted,
  onSessionExpired,
}: RoleListProps) {
  return (
    <section aria-labelledby="roles-title">
      <Card>
        <CardHeader>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Vai trò
          </p>
          <CardTitle
            id="roles-title"
            role="heading"
            aria-level={2}
            className="text-xl font-semibold"
          >
            Danh sách vai trò
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-4">
            {roles.map((role) => (
              <RoleItem
                key={role.id}
                permissions={permissions}
                role={role}
                isEditing={role.id === editingRoleId}
                onEdit={onEdit}
                onDeleted={onDeleted}
                onSessionExpired={onSessionExpired}
              />
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  )
}
