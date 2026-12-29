import { Outlet } from 'react-router'
import type { User } from './api/auth'
import VerificationNotice from './auth/VerificationNotice'

interface SignedInLayoutProps {
  user: User
  onSessionExpired: () => void
}

export default function SignedInLayout({
  user,
  onSessionExpired,
}: SignedInLayoutProps) {
  return (
    <div className="signed-in-layout">
      {!user.email_verified && (
        <VerificationNotice
          key={user.id}
          email={user.email}
          onSessionExpired={onSessionExpired}
        />
      )}
      <Outlet />
    </div>
  )
}
