import type { Browser, Page } from 'playwright'
import type { Scenario } from '../../assertions'
import type { Viewport } from '../../config'
import type { VerifyContext } from './context'
import { runEmailSteps } from './email'
import { runErrorSteps } from './errors'
import { runNoticeSteps } from './notice'
import { runResendSteps } from './resend'
import { runSignedInSteps } from './signed-in'
import { runSignedOutSteps } from './signed-out'

export async function runVerifyJourney(
  scenario: Scenario,
  browser: Browser,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const email = `verify-${viewport.label}-${runId}@example.com`
  const verifyRequests: string[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/auth/verify-email'
    ) {
      verifyRequests.push(request.url())
    }
  })
  const context: VerifyContext = {
    scenario,
    browser,
    page,
    viewport,
    email,
    runId,
    verifyRequests,
    verificationLink: '',
  }
  await runErrorSteps(context)
  await runEmailSteps(context)
  await runNoticeSteps(context)
  await runResendSteps(context)
  await runSignedInSteps(context)
  await runSignedOutSteps(context)
}
