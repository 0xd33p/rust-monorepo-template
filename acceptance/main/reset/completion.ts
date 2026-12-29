import {
  assertEqual,
  assertFontSize,
  assertPath,
  assertText,
  waitVisible,
} from '../../assertions'
import { acceptancePassword, messages } from '../../config'
import { productConfig } from '../../product/config'
import {
  assertLoadingButton,
  fillLoginForm,
  submitLogin,
  waitForAlert,
  waitForSignedIn,
} from '../../ui'
import { resetPassword, type ResetContext } from './context'

export async function runCompletionSteps({
  scenario,
  page,
  viewport,
  email,
}: ResetContext): Promise<void> {
  await scenario.step(
    'resets with the same link and shows sign-in with a success notice',
    async () => {
      const newInput = page.getByLabel(messages.resetNewPasswordLabel, {
        exact: true,
      })
      const confirmInput = page.getByLabel(messages.resetConfirmLabel, {
        exact: true,
      })
      await newInput.fill(resetPassword)
      await confirmInput.fill(resetPassword)
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/api/auth/password/reset', async (route) => {
        if (
          route.request().method() === 'POST' &&
          new URL(route.request().url()).pathname === '/api/auth/password/reset'
        ) {
          await gate
        }
        await route.continue()
      })
      try {
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/auth/password/reset',
        )
        await page
          .getByRole('button', { name: messages.resetSubmit, exact: true })
          .click()
        const loadingButton = page.getByRole('button', {
          name: messages.resetLoading,
          exact: true,
        })
        await assertLoadingButton(loadingButton, 'reset submit loading button')
        await assertFontSize(
          loadingButton,
          '17px',
          'reset loading design-system size',
        )
        release()
        const response = await responsePromise
        assertEqual(response.status(), 204, 'reset response status')
        assertEqual(
          (response.headers()['set-cookie'] ?? '').includes('session='),
          false,
          'reset does not create a session cookie',
        )
      } finally {
        release()
        await page.unroute('**/api/auth/password/reset')
      }

      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading after reset',
      )
      assertPath(page, '/login', 'login path after reset')
      await assertText(
        page.getByText(messages.resetSuccess, { exact: true }),
        messages.resetSuccess,
        'reset success notice',
      )
      await scenario.screenshot(page, `auth-${viewport.label}-reset-success`)
      const meStatus = await page.evaluate(
        async () =>
          (
            await fetch('/api/auth/me', { credentials: 'same-origin' })
          ).status,
      )
      assertEqual(meStatus, 401, 'reset does not sign the visitor in')
    },
  )

  await scenario.step(
    'rejects the old password and signs in with the new password',
    async () => {
      await fillLoginForm(page, email, acceptancePassword)
      await submitLogin(page)
      await waitForAlert(
        page,
        messages.invalidCredentials,
        'old password rejected after reset',
      )
      await fillLoginForm(page, email, resetPassword)
      await submitLogin(page)
      await waitForSignedIn(page, email)
      await page.waitForURL((url) => url.pathname === productConfig.homePath)
      assertPath(page, productConfig.homePath, 'home path after reset sign-in')
    },
  )
}
