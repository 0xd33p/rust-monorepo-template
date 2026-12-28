import type { PermissionEntry } from '../api/admin'
import { useProduct } from '../productContext'
import { permissionLabel } from './permissionLabels'

interface PermissionListProps {
  permissions: PermissionEntry[]
}

export default function PermissionList({ permissions }: PermissionListProps) {
  const { permissionLabels } = useProduct()
  return (
    <section className="admin-panel" aria-labelledby="permissions-title">
      <div className="panel-heading">
        <p className="eyebrow">Quyền</p>
        <h2 id="permissions-title">Danh mục quyền</h2>
      </div>
      <ul className="permission-catalogue">
        {permissions.map((permission) => (
          <li key={permission.code}>
            <strong>
              {permissionLabel(
                permission.code,
                permission.description,
                permissionLabels,
              )}
            </strong>
            <code>{permission.code}</code>
          </li>
        ))}
      </ul>
    </section>
  )
}
