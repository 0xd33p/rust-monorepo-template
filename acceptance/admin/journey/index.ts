import type { Page } from 'playwright'
import type { Scenario } from '../../assertions'
import type { Viewport } from '../../config'
import { runMemberGatingStep } from './gating'
import { runRoleManagementSteps } from './roles'
import {
  openAdminScreen,
  openChangePasswordFromAdminMenu,
  signInAsAdmin,
} from './session'
import { runUserAssignmentSteps } from './users'

export async function runAdminJourney(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const adminEmail = `setup-admin-${runId}@example.com`
  const targetEmail = `admin-target-${viewport.label}-${runId}@example.com`

  await signInAsAdmin(scenario, page, viewport, adminEmail)
  await openAdminScreen(scenario, page, viewport, adminEmail)
  await openChangePasswordFromAdminMenu(scenario, page)
  await runRoleManagementSteps(scenario, page, viewport, runId)
  await runUserAssignmentSteps(
    scenario,
    page,
    viewport,
    adminEmail,
    targetEmail,
  )
  await runMemberGatingStep(scenario, page, viewport, runId)
}
