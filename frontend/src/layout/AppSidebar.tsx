import { Link } from 'react-router'
import type { ComponentProps } from 'react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { NavMain } from './NavMain'
import { NavUser } from './NavUser'
import type { LayoutBrand, LayoutNavSection } from './types'
import type { SignOutState } from './useSignOut'

interface AppSidebarProps extends ComponentProps<typeof Sidebar> {
  brand: LayoutBrand
  navLabel: string
  navSections: readonly LayoutNavSection[]
  userEmail: string
  signOutState: SignOutState
  changePasswordFullPage?: boolean
}

export function AppSidebar({
  brand,
  navLabel,
  navSections,
  userEmail,
  signOutState,
  changePasswordFullPage = false,
  ...props
}: AppSidebarProps) {
  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to={brand.homePath} />}>
              <img
                src={brand.logo}
                alt=""
                className="size-8 shrink-0 rounded-lg object-contain"
              />
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{brand.name}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain ariaLabel={navLabel} sections={navSections} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser
          email={userEmail}
          signOutState={signOutState}
          changePasswordFullPage={changePasswordFullPage}
        />
      </SidebarFooter>
    </Sidebar>
  )
}
