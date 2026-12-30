import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertInputValue,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../assertions'
import { baseUrl, messages, type Viewport } from '../config'
import {
  listMessagesForRecipient,
  resetLinkFromMessage,
  resetTokenFromMessage,
  waitForMessageForRecipient,
} from '../mailpit'
import {
  assertCenteredAuthCard,
  assertLoadingButton,
  assertShadcnButton,
  assertShadcnField,
  assertShadcnFieldError,
  signOutFromUserMenu,
  waitForAlert,
} from '../ui'

export async function runForgotJourneySteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  email: string,
  runId: string,
): Promise<string> {
  let resetLink = ''
  const forgotRequests: string[] = []
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/api/auth/password/forgot'
    ) {
      forgotRequests.push(request.url())
    }
  })

  await scenario.step(
    'signs out and opens forgot password from the sign-in screen',
    async () => {
      const signOut = await signOutFromUserMenu(page)
      assertEqual(signOut.status(), 204, 'sign out status before forgot')
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading after sign-out',
      )
      const forgotLink = page.getByRole('link', {
        name: messages.forgotLink,
        exact: true,
      })
      await waitVisible(forgotLink, 'forgot password link')
      await forgotLink.click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.forgotHeading,
          exact: true,
        }),
        'forgot password heading',
      )
      assertPath(page, '/forgot-password', 'forgot password path')
      await assertCenteredAuthCard(page, `forgot-${viewport.label}`)
      await assertText(
        page.getByText(messages.forgotDescription, { exact: true }),
        messages.forgotDescription,
        'forgot password description',
      )
      await assertShadcnField(
        page.getByLabel('Email', { exact: true }),
        page.getByText('Email', { exact: true }),
        'forgot email',
        viewport.label,
      )
      const submit = page.getByRole('button', {
        name: messages.forgotSubmit,
        exact: true,
      })
      await assertShadcnButton(submit, 'forgot submit button')
      await waitVisible(
        page.getByRole('link', { name: messages.forgotBack, exact: true }),
        'forgot back to sign-in link',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-forgot-password`,
      )
    },
  )

  await scenario.step(
    'validates forgot password email in the browser without a request',
    async () => {
      const requestsBefore = forgotRequests.length
      const emailInput = page.getByLabel('Email', { exact: true })
      const submit = page.getByRole('button', {
        name: messages.forgotSubmit,
        exact: true,
      })

      await emailInput.fill('')
      await submit.click()
      await waitForAlert(page, messages.invalidEmail, 'forgot empty email error')
      await assertInputValue(emailInput, '', 'empty email preserved')

      await emailInput.fill('not-an-email')
      await submit.click()
      await waitForAlert(
        page,
        messages.invalidEmail,
        'forgot invalid email error',
      )
      await assertInputValue(
        emailInput,
        'not-an-email',
        'invalid forgot email preserved',
      )
      assertEqual(
        await emailInput.getAttribute('aria-invalid'),
        'true',
        'forgot email aria-invalid',
      )
      assertEqual(
        await emailInput.getAttribute('aria-describedby'),
        'email-error',
        'forgot email describedby',
      )
      await assertShadcnFieldError(
        page.getByRole('alert').filter({ hasText: messages.invalidEmail }),
        'forgot email error',
      )
      await page.waitForTimeout(150)
      assertEqual(
        forgotRequests.length,
        requestsBefore,
        'no forgot request sent for invalid email',
      )
    },
  )

  await scenario.step(
    'sends a reset email with loading state and generic confirmation',
    async () => {
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/api/auth/password/forgot', async (route) => {
        if (
          route.request().method() === 'POST' &&
          new URL(route.request().url()).pathname ===
            '/api/auth/password/forgot'
        ) {
          await gate
        }
        await route.continue()
      })
      try {
        const emailInput = page.getByLabel('Email', { exact: true })
        await emailInput.fill(email)
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/auth/password/forgot',
        )
        await page
          .getByRole('button', { name: messages.forgotSubmit, exact: true })
          .click()
        const loadingButton = page.getByRole('button', {
          name: messages.forgotLoading,
          exact: true,
        })
        await assertLoadingButton(
          loadingButton,
          'forgot submit loading button',
        )
        await assertShadcnButton(loadingButton, 'forgot loading button')
        release()
        const response = await responsePromise
        assertEqual(response.status(), 204, 'forgot response status')
      } finally {
        release()
        await page.unroute('**/api/auth/password/forgot')
      }

      await assertText(
        page.getByText(messages.forgotSent, { exact: true }),
        messages.forgotSent,
        'generic forgot confirmation',
      )
      const message = await waitForMessageForRecipient(
        email,
        (summary) => summary.Subject === messages.passwordResetEmailSubject,
      )
      assertEqual(
        message.Subject,
        messages.passwordResetEmailSubject,
        'reset email subject',
      )
      assertEqual(message.To[0]?.Address, email, 'reset email recipient')
      assertEqual(
        message.Text.includes('hết hạn'),
        true,
        'reset email includes expiry',
      )
      assertEqual(
        message.Text.includes('30 phút'),
        true,
        'reset email includes expiry lifetime',
      )
      resetLink = resetLinkFromMessage(message)
      assertEqual(
        resetLink.startsWith(`${baseUrl}/reset-password#token=`),
        true,
        'reset email fragment link',
      )
      assertEqual(
        resetTokenFromMessage(message).length >= 43,
        true,
        'reset email token length',
      )
      await scenario.screenshot(page, `auth-${viewport.label}-forgot-sent`)
      await page
        .getByRole('link', { name: messages.forgotBack, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading after forgot success',
      )
      assertPath(page, '/login', 'login path after forgot success')
    },
  )

  await scenario.step(
    'shows the same confirmation for an unknown email without sending mail',
    async () => {
      const unknownEmail = `unknown-${viewport.label}-${runId}@example.com`
      await page
        .getByRole('link', { name: messages.forgotLink, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.forgotHeading,
          exact: true,
        }),
        'forgot password heading for unknown email',
      )
      await page.getByLabel('Email', { exact: true }).fill(unknownEmail)
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/password/forgot',
      )
      await page
        .getByRole('button', { name: messages.forgotSubmit, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 204, 'unknown forgot response status')
      await assertText(
        page.getByText(messages.forgotSent, { exact: true }),
        messages.forgotSent,
        'generic confirmation for unknown email',
      )
      await page.waitForTimeout(200)
      const delivered = await listMessagesForRecipient(unknownEmail)
      assertEqual(delivered.length, 0, 'unknown email message count')
    },
  )

  await scenario.step(
    'shows the Vietnamese unavailable message when email delivery is disabled',
    async () => {
      await page
        .getByRole('link', { name: messages.forgotBack, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading before unavailable forgot test',
      )
      await page
        .getByRole('link', { name: messages.forgotLink, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.forgotHeading,
          exact: true,
        }),
        'forgot password heading for unavailable test',
      )
      await page.route('**/api/auth/password/forgot', async (route) => {
        if (
          route.request().method() === 'POST' &&
          new URL(route.request().url()).pathname ===
            '/api/auth/password/forgot'
        ) {
          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'service_unavailable',
                message: 'The service is temporarily unavailable.',
              },
            }),
          })
          return
        }
        await route.continue()
      })
      try {
        const unavailableEmail = `unavailable-${viewport.label}-${runId}@example.com`
        const emailInput = page.getByLabel('Email', { exact: true })
        await emailInput.fill(unavailableEmail)
        await page
          .getByRole('button', { name: messages.forgotSubmit, exact: true })
          .click()
        await waitForAlert(
          page,
          messages.forgotUnavailable,
          'forgot unavailable error',
        )
        await assertInputValue(
          emailInput,
          unavailableEmail,
          'forgot email preserved after unavailable',
        )
        await scenario.screenshot(
          page,
          `auth-${viewport.label}-forgot-unavailable`,
        )
      } finally {
        await page.unroute('**/api/auth/password/forgot')
      }
    },
  )

  return resetLink
}
