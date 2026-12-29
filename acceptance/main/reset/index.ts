import type { Browser, Page } from 'playwright'
import type { Scenario } from '../../assertions'
import { baseUrl, type Viewport } from '../../config'
import { runCompletionSteps } from './completion'
import type { ResetContext } from './context'
import { runErrorSteps } from './errors'
import {
  signInOtherContext,
  verifyOtherContextSignedOut,
} from './other-context'
import { runSignedInSteps } from './signed-in'

export async function runResetJourneySteps(
  scenario: Scenario,
  browser: Browser,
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
  const otherContext = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: baseUrl,
  })
  try {
    const otherPage = await otherContext.newPage()
    await signInOtherContext(scenario, otherPage, email)
    await runErrorSteps(context)
    await runCompletionSteps(context)
    await verifyOtherContextSignedOut(
      scenario,
      otherPage,
      otherContext,
      viewport,
    )
    await runSignedInSteps(context)
  } finally {
    await otherContext.close()
  }
}
