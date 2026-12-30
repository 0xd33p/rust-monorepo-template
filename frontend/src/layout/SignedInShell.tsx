import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from './AppSidebar'
import { SiteHeader } from './SiteHeader'
import { useSignOut } from './useSignOut'
import type { LayoutBrand, LayoutNavSection } from './types'

export interface SignedInShellProps {
  user: { email: string }
  brand: LayoutBrand
  navLabel: string
  navSections: readonly LayoutNavSection[]
  headerActions?: ReactNode
  notice?: ReactNode
  changePasswordFullPage?: boolean
  onSignedOut: () => void
  onSessionExpired: () => void
  children: ReactNode
}

export function SignedInShell({
  user,
  brand,
  navLabel,
  navSections,
  headerActions,
  notice,
  changePasswordFullPage = false,
  onSignedOut,
  onSessionExpired,
  children,
}: SignedInShellProps) {
  const location = useLocation()
  const signOutState = useSignOut({
    onSignedOut,
    onSessionExpired,
  })
  const pageTitle =
    navSections
      .flatMap((section) => section.items)
      .find((item) => item.path === location.pathname)?.label ?? brand.name

  return (
    <SidebarProvider>
      <AppSidebar
        brand={brand}
        navLabel={navLabel}
        navSections={navSections}
        userEmail={user.email}
        signOutState={signOutState}
        changePasswordFullPage={changePasswordFullPage}
      />
      <SidebarInset>
        <SiteHeader
          homePath={brand.homePath}
          homeLabel={brand.name}
          pageTitle={pageTitle}
          actions={headerActions}
        />
        {notice}
        <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
