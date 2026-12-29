import type { BrowserContext, Page } from 'playwright'
import {
  assertEqual,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../assertions'
import {
  acceptancePassword,
  baseUrl,
  messages,
  type Viewport,
} from '../../config'
import { productConfig } from '../../product/config'
import { fillLoginForm, submitLogin, waitForSignedIn } from '../../ui'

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
        'second context login heading',
      )
      await fillLoginForm(page, email, acceptancePassword)
      await submitLogin(page)
      await waitForSignedIn(page, email)
      await page.waitForURL((url) => url.pathname === productConfig.homePath)
      assertPath(page, productConfig.homePath, 'second context home path')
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
    'signs the second browser context out after the reset',
    async () => {
      const signOut = page.getByRole('button', {
        name: messages.signOut,
        exact: true,
      })
      await waitVisible(signOut, 'second context sign-out button')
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
        'second context login heading after reset',
      )
      assertPath(page, '/login', 'second context login path after reset')
      await assertText(
        page.getByText(messages.sessionExpired, { exact: true }),
        messages.sessionExpired,
        'second context session expired notice',
      )
      const cookies = await context.cookies()
      assertEqual(
        cookies.some((cookie) => cookie.name === 'session'),
        false,
        'second context session cookie removed',
      )
      const meStatus = await page.evaluate(
        async () =>
          (
            await fetch('/api/auth/me', { credentials: 'same-origin' })
          ).status,
      )
      assertEqual(meStatus, 401, 'second context stays signed out')
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-reset-other-context-signed-out`,
      )
    },
  )
}
