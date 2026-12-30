import type { ReactNode } from 'react'
import { Link } from 'react-router'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { BREADCRUMB_LABEL, SIDEBAR_TOGGLE_LABEL } from './navigation'

interface SiteHeaderProps {
  homePath: string
  homeLabel: string
  pageTitle: string
  actions?: ReactNode
}

export function SiteHeader({
  homePath,
  homeLabel,
  pageTitle,
  actions,
}: SiteHeaderProps) {
  return (
    <header
      data-slot="site-header"
      className="flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur"
    >
      <SidebarTrigger aria-label={SIDEBAR_TOGGLE_LABEL} className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-vertical:h-4" />
      <Breadcrumb aria-label={BREADCRUMB_LABEL}>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link to={homePath} />}>
              {homeLabel}
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{pageTitle}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </header>
  )
}
