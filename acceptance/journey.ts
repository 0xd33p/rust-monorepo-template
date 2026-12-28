import type { Browser, Page } from 'playwright'
import { AcceptanceRun, errorMessage, type Scenario } from './assertions'
import { viewports, type Viewport } from './config'
import { runAuthJourneySteps } from './main/auth'
import { runNotesDataJourneySteps } from './main/notes-data'
import { runSessionJourneySteps } from './main/session'
import { runNoteComposerSteps } from './notes/composer'
import { runNotesJourneySteps } from './notes/journey'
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
  const scenarioName = `main-${viewport.label}`
  await run.runScenario(scenarioName, async (scenario) => {
    const recorded = await openRecordedPage(browser, viewport, scenarioName)
    try {
      await journey(scenario, recorded.page, viewport, runId)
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

async function journey(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const email = `main-${viewport.label}-${runId}@example.com`
  const noteTitle = `Ghi chú ${viewport.label} ${runId}`
  const noteBody = `Nội dung ghi chú ${viewport.label}`
  const survivorTitle = `Ghi chú còn lại ${viewport.label} ${runId}`
  const survivorBody = 'Nội dung còn lại sau đăng nhập lại.'

  await runAuthJourneySteps(scenario, page, viewport, email)
  await runNotesDataJourneySteps(scenario, page, viewport, email)
  await runNoteComposerSteps(scenario, page, viewport, noteTitle, noteBody)
  await runNotesJourneySteps(scenario, page, viewport, {
    email,
    noteTitle,
    noteBody,
    survivorTitle,
    survivorBody,
  })
  await runSessionJourneySteps(scenario, page, viewport, {
    email,
    survivorTitle,
    survivorBody,
  })
}
