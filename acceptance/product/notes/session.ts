import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  waitVisible,
  type Scenario,
} from '../../assertions'
import { acceptancePassword, baseUrl } from '../../config'
import { messages, productConfig, type Viewport } from '../config'
import {
  failSignOutWithLoading,
  signOutNotesWithLoading,
} from './shell'
import {
  fillLoginForm,
  submitLogin,
  waitForAlert,
} from '../../ui'
import { waitForNotesSignedIn } from './ui'

interface SessionJourneyOptions {
  email: string
  survivorTitle: string
  survivorBody: string
}

export async function runSessionJourneySteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  options: SessionJourneyOptions,
): Promise<void> {
  await scenario.step(
    'shows sign-out failure and restores the Notes shell action',
    async () => {
      await failSignOutWithLoading(page)
      await waitForAlert(page, messages.serverError, 'sign out failure error')
      const signOutButton = page.getByRole('button', {
        name: messages.signOut,
        exact: true,
      })
      await waitVisible(signOutButton, 'sign out button after failure')
      assertEqual(
        await signOutButton.isDisabled(),
        false,
        'sign out enabled after failure',
      )
      assertEqual(
        await signOutButton.getAttribute('aria-busy'),
        null,
        'sign out aria-busy cleared after failure',
      )
      assertPath(
        page,
        productConfig.homePath,
        'product home path after sign out failure',
      )
    },
  )

  await scenario.step('signs out', async () => {
    await signOutNotesWithLoading(page)
  })

  await scenario.step('shows the generic sign-in error in Vietnamese', async () => {
    await page.goto(
      `${baseUrl}/login?next=${encodeURIComponent('https://evil.example/steal')}`,
      { waitUntil: 'domcontentloaded' },
    )
    await waitVisible(
      page.getByRole('heading', { name: messages.loginHeading, exact: true }),
      'login heading with unsafe next',
    )
    assertPath(page, '/login', 'unsafe next stays on login')
    await fillLoginForm(page, options.email, 'wrong password 123')
    await submitLogin(page)
    await waitForAlert(page, messages.invalidCredentials, 'invalid credentials error')
    await scenario.screenshot(page, `main-${viewport.label}-login-error`)
  })

  await scenario.step(
    'shows loading and disabled controls while signing in',
    async () => {
      let releaseLogin: () => void = () => undefined
      const loginGate = new Promise<void>((resolve) => {
        releaseLogin = resolve
      })
      await page.route('**/api/auth/login', async (route) => {
        await loginGate
        await route.continue()
      })
      try {
        await fillLoginForm(page, options.email, 'wrong password 123')
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/auth/login',
        )
        await submitLogin(page)
        const loadingButton = page.getByRole('button', {
          name: 'Đang đăng nhập…',
          exact: true,
        })
        await waitVisible(loadingButton, 'login loading button')
        assertEqual(
          await loadingButton.isDisabled(),
          true,
          'login loading button disabled',
        )
        assertEqual(
          await loadingButton.getAttribute('aria-busy'),
          'true',
          'login loading button aria-busy',
        )
        assertEqual(
          await page
            .getByRole('button', { name: 'Đăng ký', exact: true })
            .isDisabled(),
          true,
          'login mode switch disabled while submitting',
        )
        releaseLogin()
        const response = await responsePromise
        assertEqual(response.status(), 401, 'delayed login response status')
        await waitForAlert(
          page,
          messages.invalidCredentials,
          'login error after delayed response',
        )
      } finally {
        releaseLogin()
        await page.unroute('**/api/auth/login')
      }
    },
  )

  await scenario.step('signs in again and loads the saved Note', async () => {
    await fillLoginForm(page, options.email, acceptancePassword)
    await submitLogin(page)
    await waitForNotesSignedIn(page, options.email)
    assertEqual(new URL(page.url()).search, '', 'unsafe next ignored')
    await waitVisible(
      page.getByRole('heading', { name: options.survivorTitle, exact: true }),
      'note after signing in again',
    )
    await waitVisible(
      page.getByText(options.survivorBody, { exact: true }),
      'note body after signing in again',
    )
    await assertCount(
      page.getByRole('listitem'),
      1,
      'note count after signing in again',
    )
    await assertCount(
      page.getByRole('alert').filter({ hasText: messages.invalidCredentials }),
      0,
      'login error after success',
    )
  })
}
