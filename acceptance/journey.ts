import type { Browser, Page } from 'playwright'
import {
  AcceptanceRun,
  assertCount,
  assertEqual,
  assertInputValue,
  assertText,
  errorMessage,
  waitDetached,
  waitVisible,
  type Scenario,
} from './assertions'
import {
  acceptancePassword,
  messages,
  viewports,
} from './config'
import { closeRecordedPage, openRecordedPage } from './recording'
import {
  assertEmptyNotes,
  assertNoteCount,
  cancelDelete,
  confirmDelete,
  createNoteAndWait,
  fillLoginForm,
  fillRegisterForm,
  noteItem,
  openApp,
  signOut,
  startDelete,
  submitCreateNote,
  submitLogin,
  submitRegister,
  switchToLogin,
  waitForAlert,
  waitForSignedIn,
} from './ui'

type Viewport = (typeof viewports)[number]

export async function runMainJourneys(
  run: AcceptanceRun,
  browser: Browser,
  runId: string,
): Promise<void> {
  for (const viewport of viewports) {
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
  const deleteRequests: string[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'DELETE' &&
      new URL(request.url()).pathname.startsWith('/api/notes/')
    ) {
      deleteRequests.push(request.url())
    }
  })

  await scenario.step('opens the Vietnamese registration screen', async () => {
    await openApp(page)
    await waitVisible(
      page.getByText('Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.'),
      'registration description',
    )
    await assertCount(
      page.getByRole('button', { name: 'Đăng ký', exact: true }),
      1,
      'register button count',
    )
  })

  await scenario.step(
    'shows Vietnamese registration validation errors and keeps input',
    async () => {
      await fillRegisterForm(page, 'not-an-email', 'short')
      await submitRegister(page)
      await waitForAlert(page, messages.invalidEmail, 'register email error')
      await assertInputValue(
        page.getByLabel('Email', { exact: true }),
        'not-an-email',
        'invalid email value preserved',
      )
      await scenario.screenshot(page, `main-${viewport.label}-register-validation`)

      await fillRegisterForm(page, email, 'short')
      await submitRegister(page)
      await waitForAlert(page, messages.invalidPassword, 'register password error')
      await assertInputValue(
        page.getByLabel('Email', { exact: true }),
        email,
        'valid email value preserved',
      )
    },
  )

  await scenario.step('registers and signs in automatically', async () => {
    await fillRegisterForm(page, email, acceptancePassword)
    await submitRegister(page)
    await waitForSignedIn(page, email)
    await assertEmptyNotes(page)
  })

  await scenario.step('shows Vietnamese Note title validation', async () => {
    await page.getByLabel('Tiêu đề', { exact: true }).fill('   ')
    await page.getByLabel('Nội dung', { exact: true }).fill('Nội dung tạm')
    const response = await submitCreateNote(page)
    await assertEqual(response.status(), 422, 'invalid note status')
    await assertText(
      page.getByText(messages.invalidTitle, { exact: true }),
      messages.invalidTitle,
      'note title error',
    )
    await assertInputValue(
      page.getByLabel('Tiêu đề', { exact: true }),
      '   ',
      'invalid title value preserved',
    )
    await assertNoteCount(page, 0)
  })

  await scenario.step('creates a Note with title and body', async () => {
    await createNoteAndWait(page, noteTitle, noteBody)
    await assertNoteCount(page, 1)
    await scenario.screenshot(page, `main-${viewport.label}-note-created`)
  })

  await scenario.step('reload keeps the session and the Note', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitVisible(
      page.getByRole('heading', { name: messages.notesHeading, exact: true }),
      'notes heading after reload',
    )
    await assertText(page.getByText(email, { exact: true }), email, 'reloaded email')
    await waitVisible(
      page.getByRole('heading', { name: noteTitle, exact: true }),
      'reloaded note title',
    )
    await waitVisible(page.getByText(noteBody, { exact: true }), 'reloaded note body')
    await assertNoteCount(page, 1)
  })

  await scenario.step(
    'cancels deletion without sending a DELETE request and keeps the Note',
    async () => {
      await startDelete(page, noteTitle)
      await cancelDelete(page, noteTitle)
      await page.waitForTimeout(200)
      await assertEqual(deleteRequests.length, 0, 'DELETE requests after cancel')
      await waitVisible(
        page.getByRole('heading', { name: noteTitle, exact: true }),
        'note after cancelling delete',
      )
      await assertNoteCount(page, 1)
    },
  )

  await scenario.step('confirms deletion and removes the Note', async () => {
    await startDelete(page, noteTitle)
    const response = await confirmDelete(page, noteTitle)
    await assertEqual(response.status(), 204, 'delete note status')
    await waitDetached(noteItem(page, noteTitle), 'deleted note item')
    await assertEmptyNotes(page)
    await assertEqual(deleteRequests.length, 1, 'DELETE requests after confirm')
  })

  await scenario.step('creates a Note before signing out', async () => {
    await createNoteAndWait(page, survivorTitle, survivorBody)
    await assertNoteCount(page, 1)
  })

  await scenario.step('signs out', async () => {
    await signOut(page)
  })

  await scenario.step('shows the generic sign-in error in Vietnamese', async () => {
    await switchToLogin(page)
    await fillLoginForm(page, email, 'wrong password 123')
    await submitLogin(page)
    await waitForAlert(page, messages.invalidCredentials, 'invalid credentials error')
    await scenario.screenshot(page, `main-${viewport.label}-login-error`)
  })

  await scenario.step('signs in again and loads the saved Note', async () => {
    await fillLoginForm(page, email, acceptancePassword)
    await submitLogin(page)
    await waitForSignedIn(page, email)
    await waitVisible(
      page.getByRole('heading', { name: survivorTitle, exact: true }),
      'note after signing in again',
    )
    await waitVisible(
      page.getByText(survivorBody, { exact: true }),
      'note body after signing in again',
    )
    await assertNoteCount(page, 1)
    await assertCount(
      page.getByRole('alert').filter({ hasText: messages.invalidCredentials }),
      0,
      'login error after success',
    )
  })
}
