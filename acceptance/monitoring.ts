import type { Browser } from 'playwright'
import { AcceptanceRun, errorMessage } from './assertions'
import { viewports } from './config'
import { runMonitoringJourney } from './monitoring/journey'
import { closeRecordedPage, openRecordedPage } from './recording'

export async function runMonitoring(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  for (const viewport of viewports) {
    if (signal.aborted) {
      throw new Error('acceptance interrupted')
    }
    const scenarioName = `monitoring-${viewport.label}`
    await run.runScenario(scenarioName, async (scenario) => {
      const recorded = await openRecordedPage(browser, viewport, scenarioName)
      try {
        await runMonitoringJourney(scenario, recorded.page, viewport, runId)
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
