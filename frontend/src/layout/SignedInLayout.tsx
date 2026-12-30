import { FileTextIcon, KeyRoundIcon } from 'lucide-react'
import { Outlet } from 'react-router'
import type { User } from '../api/auth'
import VerificationNotice from '../auth/VerificationNotice'
import { useProduct } from '../productContext'
import {
  CHANGE_PASSWORD_LABEL,
  CHANGE_PASSWORD_PATH,
  PRODUCT_GROUP_LABEL,
  PRODUCT_NAV_LABEL,
} from './navigation'
import { SignedInShell } from './SignedInShell'

interface SignedInLayoutProps {
  user: User
  onSignedOut: () => void
  onSessionExpired: () => void
}

export default function SignedInLayout({
  user,
  onSignedOut,
  onSessionExpired,
}: SignedInLayoutProps) {
  const product = useProduct()
  const navSections = [
    {
      label: PRODUCT_GROUP_LABEL,
      items: [
        ...product.routes.map((route) => ({
          label: route.label,
          path: route.path,
          icon: <FileTextIcon />,
        })),
        {
          label: CHANGE_PASSWORD_LABEL,
          path: CHANGE_PASSWORD_PATH,
          icon: <KeyRoundIcon />,
        },
      ],
    },
  ]

  return (
    <SignedInShell
      user={user}
      brand={{
        name: product.name,
        logo: product.logo,
        homePath: product.homePath,
      }}
      navLabel={PRODUCT_NAV_LABEL}
      navSections={navSections}
      notice={
        !user.email_verified ? (
          <VerificationNotice
            key={user.id}
            email={user.email}
            onSessionExpired={onSessionExpired}
          />
        ) : null
      }
      onSignedOut={onSignedOut}
      onSessionExpired={onSessionExpired}
    >
      <Outlet />
    </SignedInShell>
  )
}
