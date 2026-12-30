import { ActivityIcon, ShieldCheckIcon, UsersIcon } from 'lucide-react'
import { useState } from 'react'
import { Outlet } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { clearAdminSession } from '../api/adminSession'
import type { User } from '../api/auth'
import { isUnauthorized } from '../api/client'
import { authErrorMessage } from '../auth/messages'
import { SignedInShell } from '../layout/SignedInShell'
import type { LayoutNavSection } from '../layout/types'
import { useProduct } from '../productContext'
import {
  ADMIN_GROUP_LABEL,
  ADMIN_MONITORING_LABEL,
  ADMIN_NAV_LABEL,
  ADMIN_ROLES_LABEL,
  ADMIN_SYSTEM_GROUP_LABEL,
  ADMIN_USERS_LABEL,
  LEAVE_ADMIN_LOADING_LABEL,
} from './navigation'
import { canManageRoles, canMonitor } from './session'

interface AdminLayoutProps {
  user: User
  onSignedOut: () => void
  onSessionExpired: () => void
}

export default function AdminLayout({
  user,
  onSignedOut,
  onSessionExpired,
}: AdminLayoutProps) {
  const [leaving, setLeaving] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const product = useProduct()
  const canManage = canManageRoles(user)
  const canMonitorArea = canMonitor(user)

  const navSections: LayoutNavSection[] = []
  if (canManage) {
    navSections.push({
      label: ADMIN_GROUP_LABEL,
      items: [
        {
          label: ADMIN_ROLES_LABEL,
          path: '/admin/roles',
          icon: <ShieldCheckIcon />,
        },
        {
          label: ADMIN_USERS_LABEL,
          path: '/admin/users',
          icon: <UsersIcon />,
        },
      ],
    })
  }
  if (canMonitorArea) {
    navSections.push({
      label: ADMIN_SYSTEM_GROUP_LABEL,
      items: [
        {
          label: ADMIN_MONITORING_LABEL,
          path: '/admin/monitoring',
          icon: <ActivityIcon />,
        },
      ],
    })
  }

  async function handleLeaveAdmin() {
    if (leaving) {
      return
    }
    setLeaving(true)
    setLeaveError(null)
    try {
      await clearAdminSession()
      window.location.assign(product.homePath)
    } catch (failure) {
      if (isUnauthorized(failure)) {
        window.location.assign(product.homePath)
        return
      }
      setLeaveError(authErrorMessage(failure).message)
      setLeaving(false)
    }
  }

  return (
    <SignedInShell
      user={user}
      brand={{
        name: product.name,
        logo: product.logo,
        homePath: '/admin',
      }}
      navLabel={ADMIN_NAV_LABEL}
      navSections={navSections}
      headerActions={
        <Button
          type="button"
          variant="secondary"
          onClick={handleLeaveAdmin}
          disabled={leaving}
          aria-busy={leaving ? true : undefined}
        >
          {leaving ? LEAVE_ADMIN_LOADING_LABEL : `Về ${product.name}`}
        </Button>
      }
      notice={
        leaveError ? (
          <Alert
            variant="destructive"
            className="mx-4 mt-4 w-auto md:mx-6"
          >
            <AlertDescription>{leaveError}</AlertDescription>
          </Alert>
        ) : null
      }
      changePasswordFullPage
      onSignedOut={onSignedOut}
      onSessionExpired={onSessionExpired}
    >
      <Outlet />
    </SignedInShell>
  )
}
