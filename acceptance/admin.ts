import type { Browser } from 'playwright'
import { AcceptanceRun, errorMessage } from './assertions'
import { runAdminJourney } from './admin/journey'
import { viewports } from './config'
import { closeRecordedPage, openRecordedPage } from './recording'

export async function runAdmin(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  for (const viewport of viewports) {
    if (signal.aborted) {
      throw new Error('acceptance interrupted')
    }
    const scenarioName = `admin-${viewport.label}`
    await run.runScenario(scenarioName, async (scenario) => {
      const recorded = await openRecordedPage(browser, viewport, scenarioName)
      try {
        await runAdminJourney(scenario, recorded.page, viewport, runId)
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
  }
}
