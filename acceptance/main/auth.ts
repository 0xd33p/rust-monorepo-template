import type { Browser, Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertInputValue,
  waitVisible,
  type Scenario,
} from '../assertions'
import {
  acceptancePassword,
  baseUrl,
  messages,
  type Viewport,
} from '../config'
import { productConfig } from '../product/config'
import { runForgotJourneySteps } from './forgot'
import { runResetJourneySteps } from './reset'
import {
  assertCenteredAuthCard,
  assertNoPasswordHints,
  assertNoSocialButtons,
  assertShadcnButton,
  assertShadcnField,
  assertShadcnFieldError,
  assertShadcnRoot,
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
      await assertShadcnRoot(page, `auth-${viewport.label}`)
      await assertCenteredAuthCard(page, `session-error-${viewport.label}`)
      const retryButton = page.getByRole('button', {
        name: 'Thử lại',
        exact: true,
      })
      await assertShadcnButton(retryButton, 'session error retry button')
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
      await assertShadcnField(
        page.getByLabel('Email', { exact: true }),
        page.getByText('Email', { exact: true }),
        'login email',
        viewport.label,
      )
      await assertShadcnButton(
        page.getByRole('button', { name: messages.loginHeading, exact: true }),
        'login submit button',
      )
      await assertCenteredAuthCard(page, `login-${viewport.label}`)
      await assertNoSocialButtons(page, `login-${viewport.label}`)
      await assertEqual(
        await page.locator('input').count(),
        2,
        'login input count',
      )
      await waitVisible(
        page.getByRole('link', { name: messages.forgotLink, exact: true }),
        'login forgot password link',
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
      await assertShadcnField(
        page.getByLabel('Mật khẩu', { exact: true }),
        page.getByText('Mật khẩu', { exact: true }),
        'register password',
        viewport.label,
      )
      await assertShadcnButton(
        page.getByRole('button', { name: 'Đăng ký', exact: true }),
        'register submit button',
      )
      await assertCenteredAuthCard(page, `register-${viewport.label}`)
      await assertNoSocialButtons(page, `register-${viewport.label}`)
      await waitVisible(
        page.getByRole('heading', {
          name: messages.registerHeading,
          exact: true,
        }),
        'register heading at layout check',
      )
      await waitVisible(
        page.getByRole('button', { name: 'Đăng nhập', exact: true }),
        'register back to login control',
      )
      await assertEqual(
        await page.locator('input').count(),
        3,
        'register input count',
      )
      await assertCount(
        page.getByLabel(/full name|họ và tên|họ tên/i),
        0,
        'register full name field count',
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
      await assertShadcnFieldError(
        page.getByRole('alert').filter({ hasText: messages.invalidEmail }),
        'register email error',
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
        'password-error',
        'register password describedby',
      )
      await assertNoPasswordHints(page, 'register')
      await assertShadcnFieldError(
        page.getByRole('alert').filter({ hasText: messages.invalidPassword }),
        'register password error',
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

  const resetLink = await runForgotJourneySteps(
    scenario,
    page,
    viewport,
    email,
    runId,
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
