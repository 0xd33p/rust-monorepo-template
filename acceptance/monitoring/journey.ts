import type { Page } from 'playwright'
import type { Scenario } from '../assertions'
import {
  acceptancePassword,
  messages,
  type Viewport,
} from '../config'
import { assertAdminNavigation, signInAtAdminPortal } from '../ui'
import { runAccessMatrix } from './access'
import { runAlertStates } from './alerts'
import {
  assertMonitoringChartsDesignSystem,
  assertMonitoringControlsDesignSystem,
} from './design-system'
import { openMonitoringForAdmin } from './overview'
import { runScreenStates } from './states'

export async function runMonitoringJourney(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const adminEmail = `setup-admin-${runId}@example.com`

  await scenario.step('signs in at the admin portal', async () => {
    await signInAtAdminPortal(page, adminEmail, acceptancePassword)
    await page.waitForURL('**/admin/roles')
    await assertAdminNavigation(page, {
      roles: true,
      users: true,
      monitoring: true,
      active: messages.adminNavRoles,
    })
  })
  await openMonitoringForAdmin(scenario, page, viewport, adminEmail, runId)
  await scenario.step(
    'uses shadcn monitoring controls, charts, and ARIA state',
    async () => {
      await assertMonitoringControlsDesignSystem(page)
      await assertMonitoringChartsDesignSystem(page)
    },
  )
  await runAlertStates(scenario, page, viewport)
  await runScreenStates(scenario, page, viewport, adminEmail)
  await runAccessMatrix(scenario, page, viewport, runId)
}
