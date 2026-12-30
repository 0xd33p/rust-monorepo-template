import { Link, useLocation } from 'react-router'
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import type { LayoutNavSection } from './types'

interface NavMainProps {
  ariaLabel: string
  sections: readonly LayoutNavSection[]
}

export function NavMain({ ariaLabel, sections }: NavMainProps) {
  const location = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()

  return (
    <nav aria-label={ariaLabel}>
      {sections.map((section) => (
        <SidebarGroup key={section.label}>
          <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
          <SidebarMenu>
            {section.items.map((item) => (
              <SidebarMenuItem key={item.path}>
                <SidebarMenuButton
                  tooltip={item.label}
                  isActive={location.pathname === item.path}
                  render={
                    <Link
                      to={item.path}
                      onClick={() => {
                        if (isMobile) {
                          setOpenMobile(false)
                        }
                      }}
                    />
                  }
                >
                  {item.icon}
                  <span>{item.label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  )
}
