import type { Browser, Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertFontSize,
  assertFontWeight,
  assertInputValue,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../assertions'
import {
  acceptancePassword,
  baseUrl,
  messages,
  type Viewport,
} from '../config'
import {
  listMessagesForRecipient,
  resetLinkFromMessage,
  resetTokenFromMessage,
  waitForLatestMessageForRecipient,
} from '../mailpit'
import { productConfig } from '../product/config'
import { runResetJourneySteps } from './reset'
import {
  assertDesignRoot,
  assertLoadingButton,
  fillRegisterForm,
  openApp,
  submitRegister,
  switchToRegister,
  waitForAlert,
  waitForSignedIn,
} from '../ui'

export async function runAuthJourneySteps(
  scenario: Scenario,
  browser: Browser,
  page: Page,
  viewport: Viewport,
  email: string,
  runId: string,
): Promise<void> {
  let resetLink = ''
  await scenario.step(
    'shows the Vietnamese session error and retries into login',
    async () => {
      await page.route('**/api/setup/status', (route) =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'internal_error' } }),
        }),
      )
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', {
          name: 'Không thể kiểm tra phiên đăng nhập',
          exact: true,
        }),
        'session error heading',
      )
      await assertDesignRoot(page, `auth-${viewport.label}`)
      const retryButton = page.getByRole('button', {
        name: 'Thử lại',
        exact: true,
      })
      await assertFontSize(
        retryButton,
        '17px',
        'session error retry design-system size',
      )
      await assertFontWeight(
        retryButton,
        '700',
        'session error retry design-system weight',
      )
      await scenario.screenshot(page, `auth-${viewport.label}-session-error`)
      await page.unroute('**/api/setup/status')
      await retryButton.click()
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading after retry',
      )
    },
  )

  await scenario.step(
    'routes the root and guards the product home with a safe return path',
    async () => {
      await openApp(page)
      assertEqual(await page.title(), productConfig.pageTitle, 'document page title')
      const faviconPath = await page.evaluate(() => {
        const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
        return icon?.href ?? ''
      })
      assertEqual(
        new URL(faviconPath).pathname,
        productConfig.logo,
        'favicon logo path',
      )
      await waitVisible(
        page.getByText(productConfig.name, { exact: true }),
        'product name on auth screen',
      )
      await assertFontSize(
        page.getByLabel('Email', { exact: true }),
        '15px',
        'login email design-system size',
      )
      await assertFontSize(
        page.getByRole('button', { name: messages.loginHeading, exact: true }),
        '17px',
        'login submit design-system size',
      )
      await assertFontWeight(
        page.getByRole('button', { name: messages.loginHeading, exact: true }),
        '700',
        'login submit design-system weight',
      )
      const homeWithQuery = `${productConfig.homePath}?from=guard`
      await page.goto(`${baseUrl}${homeWithQuery}`, {
        waitUntil: 'domcontentloaded',
      })
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading for guarded product home',
      )
      const guarded = new URL(page.url())
      assertEqual(guarded.pathname, '/login', 'guarded home redirect pathname')
      assertEqual(
        guarded.searchParams.get('next'),
        homeWithQuery,
        'guarded home redirect next',
      )
      await switchToRegister(page)
      assertEqual(
        new URL(page.url()).searchParams.get('next'),
        homeWithQuery,
        'register preserves next',
      )
      await waitVisible(
        page.getByText(productConfig.authCopy.registerDescription),
        'registration description',
      )
      await assertCount(
        page.getByRole('button', { name: 'Đăng ký', exact: true }),
        1,
        'register button count',
      )
      await assertFontSize(
        page.getByLabel('Mật khẩu', { exact: true }),
        '15px',
        'register password design-system size',
      )
      await assertFontSize(
        page.getByRole('button', { name: 'Đăng ký', exact: true }),
        '17px',
        'register submit design-system size',
      )
    },
  )

  await scenario.step(
    'shows Vietnamese registration validation errors and keeps input',
    async () => {
      await fillRegisterForm(page, 'not-an-email', 'short')
      await submitRegister(page)
      await waitForAlert(page, messages.invalidEmail, 'register email error')
      const emailInput = page.getByLabel('Email', { exact: true })
      await assertInputValue(
        emailInput,
        'not-an-email',
        'invalid email value preserved',
      )
      assertEqual(
        await emailInput.getAttribute('aria-invalid'),
        'true',
        'register email aria-invalid',
      )
      assertEqual(
        await emailInput.getAttribute('aria-describedby'),
        'email-error',
        'register email describedby',
      )
      await assertFontSize(
        page.getByRole('alert').filter({ hasText: messages.invalidEmail }),
        '13px',
        'register email error design-system size',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-register-validation`,
      )

      await fillRegisterForm(page, email, 'short')
      await submitRegister(page)
      await waitForAlert(page, messages.invalidPassword, 'register password error')
      await assertInputValue(
        page.getByLabel('Email', { exact: true }),
        email,
        'valid email value preserved',
      )
      assertEqual(
        await page
          .getByLabel('Mật khẩu', { exact: true })
          .getAttribute('aria-describedby'),
        'password-requirements password-error',
        'register password describedby',
      )
      await assertFontSize(
        page.getByRole('alert').filter({ hasText: messages.invalidPassword }),
        '13px',
        'register password error design-system size',
      )
    },
  )

  await scenario.step('registers and signs in automatically', async () => {
    await fillRegisterForm(page, email, acceptancePassword)
    await submitRegister(page)
    await waitForSignedIn(page, email)
    await page.waitForURL(
      (url) =>
        url.pathname === productConfig.homePath &&
        url.searchParams.get('from') === 'guard',
    )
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
  })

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
      await page
        .getByRole('button', { name: messages.signOut, exact: true })
        .click()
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
      await assertText(
        page.getByText(messages.forgotDescription, { exact: true }),
        messages.forgotDescription,
        'forgot password description',
      )
      await assertFontSize(
        page.getByLabel('Email', { exact: true }),
        '15px',
        'forgot email design-system size',
      )
      const submit = page.getByRole('button', {
        name: messages.forgotSubmit,
        exact: true,
      })
      await assertFontSize(submit, '17px', 'forgot submit design-system size')
      await assertFontWeight(submit, '700', 'forgot submit design-system weight')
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
      await assertFontSize(
        page.getByRole('alert').filter({ hasText: messages.invalidEmail }),
        '13px',
        'forgot email error design-system size',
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
        await assertFontSize(
          loadingButton,
          '17px',
          'forgot loading design-system size',
        )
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
      const message = await waitForLatestMessageForRecipient(email)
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

  await runResetJourneySteps(
    scenario,
    browser,
    page,
    viewport,
    email,
    runId,
    resetLink,
  )
}
