import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertInputValue,
  assertPath,
  assertText,
  waitDetached,
  waitVisible,
  type Scenario,
} from '../assertions'
import { acceptancePassword, messages } from '../config'
import {
  assertCenteredAuthCard,
  assertNoPasswordHints,
  assertShadcnButton,
  assertShadcnField,
  assertShadcnFieldError,
  clickSetupSubmit,
  fillSetupForm,
  openSetup,
  reloadSignedIn,
  submitSetup,
  waitForAlert,
  waitForSignedIn,
} from '../ui'
import { productConfig } from '../product/config'

export async function runOnboardingJourney(
  scenario: Scenario,
  mobilePage: Page,
  desktopPage: Page,
  runId: string,
): Promise<void> {
  const adminEmail = `setup-admin-${runId}@example.com`
  const setupRequests: string[] = []
  const pages = [
    { page: mobilePage, label: '390' },
    { page: desktopPage, label: '1440' },
  ]
  for (const { page } of pages) {
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        new URL(request.url()).pathname === '/api/setup/admin'
      ) {
        setupRequests.push(request.url())
      }
    })
  }

  await scenario.step(
    'shows the Vietnamese setup screen at 390px and 1440px',
    async () => {
      await openSetup(mobilePage)
      await openSetup(desktopPage)
      for (const { page, label } of pages) {
        await assertText(
          page.getByText(messages.setupDescription, { exact: true }),
          messages.setupDescription,
          'setup description',
        )
        await assertCount(
          page.getByLabel('Mã thiết lập', { exact: true }),
          0,
          'setup token input count',
        )
        for (const fieldLabel of ['Email', 'Mật khẩu', 'Xác nhận mật khẩu']) {
          await waitVisible(
            page.getByLabel(fieldLabel, { exact: true }),
            `${fieldLabel} input`,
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
        await assertShadcnField(
          page.getByLabel('Email', { exact: true }),
          page.getByText('Email', { exact: true }),
          'setup email',
          label,
        )
        await assertShadcnButton(
          page.getByRole('button', {
            name: messages.setupSubmit,
            exact: true,
          }),
          'setup submit button',
        )
        assertEqual(
          await page
            .getByLabel('Mật khẩu', { exact: true })
            .getAttribute('aria-describedby'),
          null,
          'setup password describedby',
        )
        await assertNoPasswordHints(page, 'setup')
        await assertCenteredAuthCard(page, `setup-${label}`)
      }
      await scenario.screenshot(mobilePage, 'onboarding-390')
      await scenario.screenshot(desktopPage, 'onboarding-1440')
    },
  )

  await scenario.step(
    'rejects mismatched password confirmation without a request at both widths',
    async () => {
      for (const { page, label } of pages) {
        const requestsBefore = setupRequests.length
        await fillSetupForm(
          page,
          adminEmail,
          acceptancePassword,
          'different password 2026',
        )
        await clickSetupSubmit(page)
        await waitForAlert(
          page,
          messages.setupConfirmMismatch,
          `setup confirmation mismatch at ${label}px`,
        )
        await page.waitForTimeout(150)
        await assertEqual(
          setupRequests.length,
          requestsBefore,
          `setup requests after mismatch at ${label}px`,
        )
        await assertInputValue(
          page.getByLabel('Email', { exact: true }),
          adminEmail,
          `setup email preserved after mismatch at ${label}px`,
        )
      }
    },
  )

  await scenario.step(
    'maps setup validation errors to Vietnamese at both widths',
    async () => {
      for (const { page, label } of pages) {
        await fillSetupForm(page, 'not-an-email', acceptancePassword)
        const emailResponse = await submitSetup(page)
        await assertEqual(
          emailResponse.status(),
          422,
          `setup invalid email status at ${label}px`,
        )
        await waitForAlert(
          page,
          messages.invalidEmail,
          `setup email error at ${label}px`,
        )
        await assertShadcnFieldError(
          page.getByRole('alert').filter({ hasText: messages.invalidEmail }),
          `setup email error at ${label}px`,
        )

        await fillSetupForm(page, adminEmail, 'short')
        const passwordResponse = await submitSetup(page)
        await assertEqual(
          passwordResponse.status(),
          422,
          `setup invalid password status at ${label}px`,
        )
        await waitForAlert(
          page,
          messages.invalidPassword,
          `setup password error at ${label}px`,
        )
        await assertShadcnFieldError(
          page.getByRole('alert').filter({ hasText: messages.invalidPassword }),
          `setup password error at ${label}px`,
        )
        assertEqual(
          await page
            .getByLabel('Mật khẩu', { exact: true })
            .getAttribute('aria-describedby'),
          'password-error',
          `setup password describedby at ${label}px`,
        )
        await scenario.screenshot(page, `onboarding-${label}-validation`)
      }
    },
  )

  await scenario.step(
    'completes setup and signs the admin into the product home',
    async () => {
      await fillSetupForm(mobilePage, adminEmail, acceptancePassword)
      const response = await submitSetup(mobilePage)
      await assertEqual(response.status(), 201, 'setup completion status')
      await waitForSignedIn(mobilePage, adminEmail)
      await mobilePage.waitForURL(
        (url) => url.pathname === productConfig.homePath,
      )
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
      await mobilePage.waitForURL(
        (url) => url.pathname === productConfig.homePath,
      )
    },
  )

  await scenario.step(
    'hides the setup screen after completion at 1440px',
    async () => {
      await desktopPage.reload({ waitUntil: 'domcontentloaded' })
      await waitVisible(
        desktopPage.getByRole('heading', {
          name: messages.loginHeading,
          exact: true,
        }),
        'auth heading after setup completion',
      )
      assertPath(
        desktopPage,
        '/login',
        'setup route redirects to login after completion',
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
