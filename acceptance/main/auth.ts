import type { Browser, Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertFontSize,
  assertFontWeight,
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
  assertDesignRoot,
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
