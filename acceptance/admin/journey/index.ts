import type { Page } from 'playwright'
import type { Scenario } from '../../assertions'
import type { Viewport } from '../../config'
import { runMemberGatingStep } from './gating'
import { runRoleManagementSteps } from './roles'
import { openAdminScreen, signInAsAdmin } from './session'

export async function runAdminJourney(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const adminEmail = `setup-admin-${runId}@example.com`

  await signInAsAdmin(scenario, page, adminEmail)
  await openAdminScreen(scenario, page, viewport)
  await runRoleManagementSteps(scenario, page, viewport, runId)
  await runMemberGatingStep(scenario, page, viewport, runId)
}
