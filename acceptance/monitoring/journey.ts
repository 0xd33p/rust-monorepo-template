import type { Page } from 'playwright'
import { waitVisible, type Scenario } from '../assertions'
import { messages, type Viewport } from '../config'
import { signInAs } from '../admin/journey/session'
import { runAccessMatrix } from './access'
import { runAlertStates } from './alerts'
import { openMonitoringForAdmin } from './overview'
import { runScreenStates } from './states'

export async function runMonitoringJourney(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const adminEmail = `setup-admin-${runId}@example.com`

  await scenario.step('signs in as the onboarded admin', async () => {
    await signInAs(page, adminEmail)
    await waitVisible(
      page.getByRole('button', { name: messages.monitoringNav, exact: true }),
      'monitoring nav button',
    )
  })
  await openMonitoringForAdmin(scenario, page, viewport, adminEmail, runId)
  await runAlertStates(scenario, page, viewport)
  await runScreenStates(scenario, page, viewport)
  await runAccessMatrix(scenario, page, viewport, runId)
}
