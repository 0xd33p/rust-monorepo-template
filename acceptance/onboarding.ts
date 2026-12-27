import type { Browser } from 'playwright'
import { AcceptanceRun, errorMessage } from './assertions'
import { viewports } from './config'
import { runOnboardingJourney } from './onboarding/journey'
import { closeRecordedPage, openRecordedPage } from './recording'

const mobileViewport = viewports[0]
const desktopViewport = viewports[1]

export async function runOnboarding(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  await run.runScenario('onboarding', async (scenario) => {
    if (signal.aborted) {
      throw new Error('acceptance interrupted')
    }
    const recordedMobile = await openRecordedPage(
      browser,
      mobileViewport,
      'onboarding-390',
    )
    const recordedDesktop = await openRecordedPage(
      browser,
      desktopViewport,
      'onboarding-1440',
    )
    try {
      await runOnboardingJourney(
        scenario,
        recordedMobile.page,
        recordedDesktop.page,
        runId,
      )
    } catch (error) {
      await scenario
        .screenshot(recordedMobile.page, 'onboarding-failure')
        .catch((screenshotError) => {
          console.error(
            `    WARN could not capture failure screenshot: ${errorMessage(screenshotError)}`,
          )
        })
      throw error
    } finally {
      await closeRecordedPage(recordedMobile, scenario, 'onboarding-390')
      await closeRecordedPage(recordedDesktop, scenario, 'onboarding-1440')
    }
  })
}
