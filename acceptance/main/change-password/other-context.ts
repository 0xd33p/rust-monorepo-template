import type { BrowserContext, Page } from 'playwright'
import {
  assertEqual,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../assertions'
import { baseUrl, messages, type Viewport } from '../../config'
import { productConfig } from '../../product/config'
import {
  fillLoginForm,
  submitLogin,
  waitForAlert,
  waitForSignedIn,
} from '../../ui'
import { newPassword, oldPassword } from './context'

export async function signInOtherContext(
  scenario: Scenario,
  page: Page,
  email: string,
): Promise<void> {
  await scenario.step(
    'signs the same User in from a second browser context',
    async () => {
      await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'change second context login heading',
      )
      await fillLoginForm(page, email, oldPassword)
      await submitLogin(page)
      await waitForSignedIn(page, email)
      await page.waitForURL((url) => url.pathname === productConfig.homePath)
      assertPath(page, productConfig.homePath, 'change second context home path')
    },
  )
}

export async function verifyOtherContextSignedOut(
  scenario: Scenario,
  page: Page,
  context: BrowserContext,
  viewport: Viewport,
): Promise<void> {
  await scenario.step(
    'rejects the next request from the other browser context',
    async () => {
      const signOut = page.getByRole('button', {
        name: messages.signOut,
        exact: true,
      })
      await waitVisible(signOut, 'change second context sign-out button')
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/logout',
      )
      await signOut.click()
      const response = await responsePromise
      assertEqual(response.status(), 401, 'stale second context logout status')
      const body = (await response.json()) as {
        error?: { code?: string }
      }
      assertEqual(
        body.error?.code,
        'unauthorized',
        'stale second context error code',
      )
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'change second context login heading after revocation',
      )
      assertPath(page, '/login', 'change second context login path')
      await assertText(
        page.getByText(messages.sessionExpired, { exact: true }),
        messages.sessionExpired,
        'change second context session expired notice',
      )
      const cookies = await context.cookies()
      assertEqual(
        cookies.some((cookie) => cookie.name === 'session'),
        false,
        'change second context session cookie removed',
      )
      const meStatus = await page.evaluate(
        async () =>
          (
            await fetch('/api/auth/me', { credentials: 'same-origin' })
          ).status,
      )
      assertEqual(meStatus, 401, 'change second context stays signed out')
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-other-context-signed-out`,
      )
    },
  )
}

export async function verifyOldPasswordRejectedAndNewWorks(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  email: string,
): Promise<void> {
  await scenario.step(
    'rejects the old password and signs in with the new password',
    async () => {
      await fillLoginForm(page, email, oldPassword)
      await submitLogin(page)
      await waitForAlert(
        page,
        messages.invalidCredentials,
        'old password rejected after change',
      )
      await fillLoginForm(page, email, newPassword)
      await submitLogin(page)
      await waitForSignedIn(page, email)
      await page.waitForURL((url) => url.pathname === productConfig.homePath)
      assertPath(page, productConfig.homePath, 'home path after change sign-in')
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-new-password-sign-in`,
      )
    },
  )
}
