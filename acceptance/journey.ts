import type { Browser, Page } from 'playwright'
import { AcceptanceRun, errorMessage, type Scenario } from './assertions'
import { viewports, type Viewport } from './config'
import { runAuthJourneySteps } from './main/auth'
import { runChangePasswordJourney } from './main/change-password'
import { runVerifyJourney } from './main/verify'
import { closeRecordedPage, openRecordedPage } from './recording'

export async function runMainJourneys(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  for (const viewport of viewports) {
    if (signal.aborted) {
      throw new Error('acceptance interrupted')
    }
    await runMainJourney(run, browser, viewport, runId)
  }
}

async function runMainJourney(
  run: AcceptanceRun,
  browser: Browser,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const scenarioName = `auth-${viewport.label}`
  await run.runScenario(scenarioName, async (scenario) => {
    const recorded = await openRecordedPage(browser, viewport, scenarioName)
    try {
      await journey(scenario, browser, recorded.page, viewport, runId)
    } catch (error) {
      await scenario
        .screenshot(recorded.page, `${scenarioName}-failure`)
        .catch((screenshotError) => {
          console.error(
            `    WARN could not capture failure screenshot: ${errorMessage(screenshotError)}`,
          )
        })
      throw error
    } finally {
      await closeRecordedPage(recorded, scenario, scenarioName)
    }
  })

  const changeScenarioName = `change-password-${viewport.label}`
  await run.runScenario(changeScenarioName, async (scenario) => {
    const recorded = await openRecordedPage(
      browser,
      viewport,
      changeScenarioName,
    )
    try {
      await runChangePasswordJourney(
        scenario,
        browser,
        recorded.page,
        viewport,
        runId,
      )
    } catch (error) {
      await scenario
        .screenshot(recorded.page, `${changeScenarioName}-failure`)
        .catch((screenshotError) => {
          console.error(
            `    WARN could not capture failure screenshot: ${errorMessage(screenshotError)}`,
          )
        })
      throw error
    } finally {
      await closeRecordedPage(recorded, scenario, changeScenarioName)
    }
  })

  const verifyScenarioName = `verify-email-${viewport.label}`
  await run.runScenario(verifyScenarioName, async (scenario) => {
    const recorded = await openRecordedPage(
      browser,
      viewport,
      verifyScenarioName,
    )
    try {
      await runVerifyJourney(
        scenario,
        browser,
        recorded.page,
        viewport,
        runId,
      )
    } catch (error) {
      await scenario
        .screenshot(recorded.page, `${verifyScenarioName}-failure`)
        .catch((screenshotError) => {
          console.error(
            `    WARN could not capture failure screenshot: ${errorMessage(screenshotError)}`,
          )
        })
      throw error
    } finally {
      await closeRecordedPage(recorded, scenario, verifyScenarioName)
    }
  })
}

async function journey(
  scenario: Scenario,
  browser: Browser,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const email = `auth-${viewport.label}-${runId}@example.com`

  await runAuthJourneySteps(scenario, browser, page, viewport, email, runId)
}
