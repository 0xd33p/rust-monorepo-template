import type { Page } from 'playwright'
import { waitVisible } from '../assertions'
import { messages } from '../config'

export async function openAdminRolesView(page: Page): Promise<void> {
  await page
    .getByRole('link', { name: messages.adminNavRoles, exact: true })
    .click()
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
  await page
    .getByRole('link', { name: messages.monitoringNav, exact: true })
    .click()
  await page.waitForURL('**/admin/monitoring')
  await waitVisible(
    page.getByRole('heading', { name: messages.monitoringHeading, exact: true }),
    'monitoring heading',
  )
}
