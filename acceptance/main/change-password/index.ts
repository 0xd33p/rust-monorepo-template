import type { Browser, Page } from 'playwright'
import type { Scenario } from '../../assertions'
import { baseUrl, type Viewport } from '../../config'
import type { ChangeContext } from './context'
import { isChangePasswordRequest } from './fill'
import { runLockoutStep } from './lockout'
import { runMismatchStep } from './mismatch'
import {
  signInOtherContext,
  verifyOldPasswordRejectedAndNewWorks,
  verifyOtherContextSignedOut,
} from './other-context'
import { runPolicyValidationStep } from './policy'
import {
  assertSignedOutRedirect,
  openChangeScreenFromNotes,
} from './screen'
import { runChangeSuccessStep } from './success'
import { runWrongCurrentStep } from './wrong-current'

export async function runChangePasswordJourney(
  scenario: Scenario,
  browser: Browser,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const requests: string[] = []
  page.on('request', (request) => {
    if (isChangePasswordRequest(request)) {
      requests.push(request.url())
    }
  })
  const email = `change-${viewport.label}-${runId}@example.com`
  const context: ChangeContext = {
    scenario,
    page,
    viewport,
    email,
    runId,
    requests,
  }
  const otherContext = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: baseUrl,
  })
  try {
    const otherPage = await otherContext.newPage()
    await assertSignedOutRedirect(scenario, page)
    await openChangeScreenFromNotes(scenario, page, viewport, email)
    await runMismatchStep(context)
    await runPolicyValidationStep(context)
    await runWrongCurrentStep(context)
    await signInOtherContext(scenario, otherPage, email)
    await runChangeSuccessStep(context)
    await verifyOtherContextSignedOut(
      scenario,
      otherPage,
      otherContext,
      viewport,
    )
    await verifyOldPasswordRejectedAndNewWorks(
      scenario,
      otherPage,
      viewport,
      email,
    )
    await runLockoutStep(context)
  } finally {
    await otherContext.close()
  }
}
