import type { Page } from 'playwright'
import { waitVisible } from '../assertions'
import { messages } from '../config'
import { clickAdminNavLink } from '../ui'

export async function openAdminRolesView(page: Page): Promise<void> {
  await clickAdminNavLink(page, messages.adminNavRoles)
  await page.waitForURL('**/admin/roles')
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminRolesHeading,
      exact: true,
    }),
    'admin roles heading',
  )
}

export async function openMonitoringView(page: Page): Promise<void> {
  await clickAdminNavLink(page, messages.monitoringNav)
  await page.waitForURL('**/admin/monitoring')
  await waitVisible(
    page.getByRole('heading', { name: messages.monitoringHeading, exact: true }),
    'monitoring heading',
  )
}
