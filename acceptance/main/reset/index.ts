import type { Page } from 'playwright'
import type { Scenario } from '../../assertions'
import type { Viewport } from '../../config'
import { runCompletionSteps } from './completion'
import type { ResetContext } from './context'
import { runErrorSteps } from './errors'
import { runSignedInSteps } from './signed-in'

export async function runResetJourneySteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  email: string,
  runId: string,
  resetLink: string,
): Promise<void> {
  const resetRequests: string[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/auth/password/reset'
    ) {
      resetRequests.push(request.url())
    }
  })
  const context: ResetContext = {
    scenario,
    page,
    viewport,
    email,
    runId,
    resetLink,
    resetRequests,
  }
  await runErrorSteps(context)
  await runCompletionSteps(context)
  await runSignedInSteps(context)
}
