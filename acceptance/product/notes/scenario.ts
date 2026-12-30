import type { Browser, Page } from 'playwright'
import {
  AcceptanceRun,
  assertEqual,
  errorMessage,
  waitVisible,
  type Scenario,
} from '../../assertions'
import {
  acceptancePassword,
  baseUrl,
  viewports,
  type Viewport,
} from '../../config'
import { closeRecordedPage, openRecordedPage } from '../../recording'
import {
  fillRegisterForm,
  submitRegister,
  switchToRegister,
} from '../../ui'
import { messages, productConfig } from '../config'
import {
  runNoAccessJourney,
  runProductEntryStep,
} from './access'
import { runNoteComposerSteps } from './composer'
import { runNotesDataJourneySteps } from './data'
import { runIsolation } from './isolation'
import { runNotesJourneySteps } from './journey'
import { runSessionJourneySteps } from './session'
import { assertEmptyNotes, waitForNotesSignedIn } from './ui'

export async function runProductAcceptance(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
  signal: AbortSignal,
): Promise<void> {
  for (const viewport of viewports) {
    if (signal.aborted) {
      throw new Error('acceptance interrupted')
    }
    const scenarioName = `main-${viewport.label}`
    await run.runScenario(scenarioName, async (scenario) => {
      const recorded = await openRecordedPage(browser, viewport, scenarioName)
      try {
        await runNotesScenario(scenario, recorded.page, viewport, runId)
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
  if (signal.aborted) {
    throw new Error('acceptance interrupted')
  }
  await runIsolation(run, browser, runId)
}

async function runNotesScenario(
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

  await scenario.step('registers and signs in automatically', async () => {
    await page.goto(
      `${baseUrl}${productConfig.homePath}?from=guard`,
      { waitUntil: 'domcontentloaded' },
    )
    await waitVisible(
      page.getByRole('heading', { name: messages.loginHeading, exact: true }),
      'login heading for guarded product home',
    )
    await switchToRegister(page)
    await fillRegisterForm(page, email, acceptancePassword)
    await submitRegister(page)
    await waitForNotesSignedIn(page, email)
    const landed = new URL(page.url())
    assertEqual(
      landed.pathname,
      productConfig.homePath,
      'register landing path',
    )
    assertEqual(
      landed.searchParams.get('from'),
      'guard',
      'safe next used after registration',
    )
    await assertEmptyNotes(page)
  })

  await runProductEntryStep(scenario, page, viewport, email)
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
  await runNoAccessJourney(scenario, page, viewport, runId)
}
