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
  setupToken,
  viewports,
} from './config'
import { closeRecordedPage, openRecordedPage } from './recording'
import {
  assertEmptyNotes,
  clickSetupSubmit,
  fillSetupForm,
  openSetup,
  reloadSignedIn,
  submitSetup,
  waitForAlert,
  waitForSignedIn,
} from './ui'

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
      await journey(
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

async function journey(
  scenario: Scenario,
  mobilePage: Page,
  desktopPage: Page,
  runId: string,
): Promise<void> {
  const adminEmail = `setup-admin-${runId}@example.com`
  const wrongToken = 'wrong-setup-token-000000'
  const setupRequests: string[] = []
  mobilePage.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/setup/admin'
    ) {
      setupRequests.push(request.url())
    }
  })

  await scenario.step(
    'shows the Vietnamese setup screen at 390px and 1440px',
    async () => {
      await openSetup(mobilePage)
      await openSetup(desktopPage)
      for (const page of [mobilePage, desktopPage]) {
        await assertText(
          page.getByText(messages.setupDescription, { exact: true }),
          messages.setupDescription,
          'setup description',
        )
        for (const label of [
          'Mã thiết lập',
          'Email',
          'Mật khẩu',
          'Xác nhận mật khẩu',
        ]) {
          await waitVisible(
            page.getByLabel(label, { exact: true }),
            `${label} input`,
          )
        }
        await assertCount(
          page.getByRole('button', {
            name: messages.setupSubmit,
            exact: true,
          }),
          1,
          'setup submit button count',
        )
      }
      await scenario.screenshot(mobilePage, 'onboarding-390')
      await scenario.screenshot(desktopPage, 'onboarding-1440')
    },
  )

  await scenario.step(
    'rejects mismatched password confirmation without a request',
    async () => {
      const requestsBefore = setupRequests.length
      await fillSetupForm(
        mobilePage,
        setupToken,
        adminEmail,
        acceptancePassword,
        'different password 2026',
      )
      await clickSetupSubmit(mobilePage)
      await waitForAlert(
        mobilePage,
        messages.setupConfirmMismatch,
        'setup confirmation mismatch',
      )
      await mobilePage.waitForTimeout(150)
      await assertEqual(
        setupRequests.length,
        requestsBefore,
        'setup requests after mismatch',
      )
      await assertInputValue(
        mobilePage.getByLabel('Email', { exact: true }),
        adminEmail,
        'setup email preserved after mismatch',
      )
    },
  )

  await scenario.step(
    'maps setup validation errors to Vietnamese',
    async () => {
      await fillSetupForm(
        mobilePage,
        setupToken,
        'not-an-email',
        acceptancePassword,
      )
      const emailResponse = await submitSetup(mobilePage)
      await assertEqual(emailResponse.status(), 422, 'setup invalid email status')
      await waitForAlert(mobilePage, messages.invalidEmail, 'setup email error')

      await fillSetupForm(mobilePage, setupToken, adminEmail, 'short')
      const passwordResponse = await submitSetup(mobilePage)
      await assertEqual(
        passwordResponse.status(),
        422,
        'setup invalid password status',
      )
      await waitForAlert(
        mobilePage,
        messages.invalidPassword,
        'setup password error',
      )
    },
  )

  await scenario.step(
    'rejects the wrong setup token at both widths',
    async () => {
      await fillSetupForm(
        mobilePage,
        wrongToken,
        adminEmail,
        acceptancePassword,
      )
      const mobileResponse = await submitSetup(mobilePage)
      await assertEqual(
        mobileResponse.status(),
        403,
        'setup wrong token status at 390px',
      )
      await waitForAlert(
        mobilePage,
        messages.invalidSetupToken,
        'setup token error at 390px',
      )
      await waitVisible(
        mobilePage.getByRole('heading', {
          name: messages.setupHeading,
          exact: true,
        }),
        'setup heading after wrong token at 390px',
      )
      await scenario.screenshot(mobilePage, 'onboarding-390-token-error')

      await fillSetupForm(
        desktopPage,
        wrongToken,
        adminEmail,
        acceptancePassword,
      )
      const desktopResponse = await submitSetup(desktopPage)
      await assertEqual(
        desktopResponse.status(),
        403,
        'setup wrong token status at 1440px',
      )
      await waitForAlert(
        desktopPage,
        messages.invalidSetupToken,
        'setup token error at 1440px',
      )
      await scenario.screenshot(desktopPage, 'onboarding-1440-token-error')
    },
  )

  await scenario.step(
    'completes setup and signs the admin into Notes',
    async () => {
      await fillSetupForm(
        mobilePage,
        setupToken,
        adminEmail,
        acceptancePassword,
      )
      const response = await submitSetup(mobilePage)
      await assertEqual(response.status(), 201, 'setup completion status')
      await waitForSignedIn(mobilePage, adminEmail)
      await assertEmptyNotes(mobilePage)
      await waitDetached(
        mobilePage.getByRole('heading', {
          name: messages.setupHeading,
          exact: true,
        }),
        'setup heading after completion',
      )
      await assertCount(
        mobilePage.getByRole('heading', {
          name: messages.setupHeading,
          exact: true,
        }),
        0,
        'setup heading count after completion',
      )
      await scenario.screenshot(mobilePage, 'onboarding-390-complete')
      await reloadSignedIn(mobilePage, adminEmail)
      await assertEmptyNotes(mobilePage)
    },
  )

  await scenario.step(
    'hides the setup screen after completion at 1440px',
    async () => {
      await desktopPage.reload({ waitUntil: 'domcontentloaded' })
      await waitVisible(
        desktopPage.getByRole('heading', {
          name: messages.registerHeading,
          exact: true,
        }),
        'auth heading after setup completion',
      )
      await assertCount(
        desktopPage.getByRole('heading', {
          name: messages.setupHeading,
          exact: true,
        }),
        0,
        'setup heading count after completion at 1440px',
      )
      await scenario.screenshot(desktopPage, 'onboarding-1440-after-completion')
    },
  )
}
