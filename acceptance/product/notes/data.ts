import type { Page } from 'playwright'
import {
  assertEqual,
  assertPath,
  waitVisible,
  type Scenario,
} from '../../assertions'
import { acceptancePassword } from '../../config'
import { messages, productConfig, type Viewport } from '../config'
import {
  assertSignedInEmail,
  fillLoginForm,
  submitLogin,
  waitForAlert,
  waitForSignedIn,
} from '../../ui'
import { assertEmptyNotes } from './ui'

export async function runNotesDataJourneySteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  email: string,
): Promise<void> {
  await scenario.step(
    'loads Notes after session bootstrap with loading and error states',
    async () => {
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/api/notes', async (route) => {
        if (route.request().method() === 'GET') {
          await gate
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({
              error: { code: 'internal_error', message: 'Internal error' },
            }),
          })
          return
        }
        await route.continue()
      })
      try {
        const reload = page.reload({ waitUntil: 'domcontentloaded' })
        await assertSignedInEmail(
          page,
          email,
          'signed-in email while notes load',
        )
        await waitVisible(
          page.getByRole('status').filter({ hasText: 'Đang tải ghi chú…' }),
          'notes loading state',
        )
        release()
        await reload
      } finally {
        release()
        await page.unroute('**/api/notes')
      }
      await waitVisible(
        page.getByRole('heading', {
          name: 'Không thể tải ghi chú',
          exact: true,
        }),
        'notes load error heading',
      )
      await waitForAlert(page, messages.serverError, 'notes load error alert')
      const retryButton = page.getByRole('button', {
        name: 'Thử lại',
        exact: true,
      })
      await waitVisible(retryButton, 'notes retry button')
      await scenario.screenshot(
        page,
        `main-${viewport.label}-notes-load-error`,
      )
      await retryButton.click()
      await assertEmptyNotes(page)
    },
  )

  await scenario.step(
    'requires sign-in again when Notes load expires the session',
    async () => {
      await page.route('**/api/notes', async (route) => {
        if (route.request().method() === 'GET') {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({
              error: { code: 'unauthorized', message: 'Unauthorized' },
            }),
          })
          return
        }
        await route.continue()
      })
      try {
        await page.reload({ waitUntil: 'domcontentloaded' })
        await waitVisible(
          page.getByRole('heading', {
            name: messages.loginHeading,
            exact: true,
          }),
          'login heading after expired notes session',
        )
      } finally {
        await page.unroute('**/api/notes')
      }
      assertPath(page, '/login', 'expired notes redirects to login')
      const expiredUrl = new URL(page.url())
      assertEqual(
        expiredUrl.searchParams.get('next'),
        `${productConfig.homePath}?from=guard`,
        'expired notes next path',
      )
      await waitVisible(
        page.getByText(
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
          { exact: true },
        ),
        'expired notes notice',
      )
      await fillLoginForm(page, email, acceptancePassword)
      await submitLogin(page)
      await waitForSignedIn(page, email)
      await assertEmptyNotes(page)
    },
  )
}
