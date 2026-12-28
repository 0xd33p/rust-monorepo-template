import type { Role } from '../api/admin'
import UserAssignment from './UserAssignment'
import './styles/layout.css'
import './styles/users.css'

interface UsersScreenProps {
  roles: Role[]
  onSessionExpired: () => void
}

export default function UsersScreen({
  roles,
  onSessionExpired,
}: UsersScreenProps) {
  return (
    <main className="admin-main">
      <div className="admin-page admin-page-users">
        <div className="panel-heading admin-page-heading">
          <p className="eyebrow">Quản trị người dùng</p>
          <h1>Người dùng</h1>
          <p className="lede">
            Tìm người dùng theo email và gán vai trò phù hợp.
          </p>
        </div>
        <UserAssignment roles={roles} onSessionExpired={onSessionExpired} />
      </div>
    </main>
  )
}
