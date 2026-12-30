import type { Page, Response } from 'playwright'
import {
  assertEqual,
  assertPath,
  waitDetached,
  waitVisible,
} from '../../assertions'
import { messages } from '../config'
import {
  assertLoadingButton,
  openUserMenu,
  userMenuAction,
} from '../../ui'

async function signOutWithLoading(
  page: Page,
  outcome: 'success' | 'failure',
): Promise<Response> {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/auth/logout', async (route) => {
    if (
      route.request().method() === 'POST' &&
      new URL(route.request().url()).pathname === '/api/auth/logout'
    ) {
      await gate
      if (outcome === 'failure') {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'internal_error', message: 'Internal error' },
          }),
        })
        return
      }
    }
    await route.continue()
  })
  try {
    await openUserMenu(page)
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/auth/logout',
    )
    await userMenuAction(page, messages.signOut).click()
    await assertLoadingButton(
      userMenuAction(page, messages.signOutLoading),
      'notes sign out loading menu item',
    )
    release()
    return await responsePromise
  } finally {
    release()
    await page.unroute('**/api/auth/logout')
  }
}

export async function failSignOutWithLoading(page: Page): Promise<Response> {
  const response = await signOutWithLoading(page, 'failure')
  assertEqual(response.status(), 500, 'notes sign out failure status')
  return response
}

export async function signOutNotesWithLoading(page: Page): Promise<void> {
  const response = await signOutWithLoading(page, 'success')
  assertEqual(response.status(), 204, 'notes sign out status')
  await waitVisible(
    page.getByRole('heading', { name: messages.loginHeading, exact: true }),
    'login heading after sign-out',
  )
  assertPath(page, '/login', 'login path after sign-out')
  await waitDetached(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading after sign-out',
  )
}
