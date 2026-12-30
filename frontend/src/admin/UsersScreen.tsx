import type { Role } from '../api/admin'
import UserAssignment from './UserAssignment'

interface UsersScreenProps {
  roles: Role[]
  onSessionExpired: () => void
}

export default function UsersScreen({
  roles,
  onSessionExpired,
}: UsersScreenProps) {
  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Quản trị người dùng
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Người dùng</h1>
        <p className="max-w-[52ch] text-base text-muted-foreground">
          Tìm người dùng theo email và gán vai trò phù hợp.
        </p>
      </div>
      <UserAssignment roles={roles} onSessionExpired={onSessionExpired} />
    </div>
  )
}
