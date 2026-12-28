import type { Page } from 'playwright'
import { assertEqual, assertPath, waitDetached, waitVisible } from '../assertions'
import { messages } from '../config'

export async function signOutAdminWithLoading(page: Page): Promise<void> {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/auth/logout', async (route) => {
    if (route.request().method() === 'POST') {
      await gate
    }
    await route.continue()
  })
  try {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/auth/logout',
    )
    await page
      .getByRole('button', { name: 'Đăng xuất', exact: true })
      .click()
    const loadingButton = page.getByRole('button', {
      name: 'Đang đăng xuất…',
      exact: true,
    })
    await waitVisible(loadingButton, 'admin sign out loading button')
    assertEqual(
      await loadingButton.isDisabled(),
      true,
      'admin sign out loading disabled',
    )
    assertEqual(
      await loadingButton.getAttribute('aria-busy'),
      'true',
      'admin sign out loading aria-busy',
    )
    release()
    const response = await responsePromise
    assertEqual(response.status(), 204, 'admin sign out status')
  } finally {
    release()
    await page.unroute('**/api/auth/logout')
  }
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminLoginHeading,
      exact: true,
    }),
    'admin login heading after sign-out',
  )
  await waitDetached(
    page.getByRole('navigation', {
      name: messages.adminNavLabel,
      exact: true,
    }),
    'admin navigation after sign-out',
  )
}

export async function leaveAdminToNotesWithLoading(
  page: Page,
): Promise<void> {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/admin/session', async (route) => {
    if (route.request().method() === 'DELETE') {
      await gate
    }
    await route.continue()
  })
  try {
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === '/api/admin/session',
    )
    await page
      .getByRole('button', { name: messages.adminBackToNotes, exact: true })
      .click()
    const loadingButton = page.getByRole('button', {
      name: 'Đang rời…',
      exact: true,
    })
    await waitVisible(loadingButton, 'leave admin loading button')
    assertEqual(
      await loadingButton.isDisabled(),
      true,
      'leave admin loading disabled',
    )
    assertEqual(
      await loadingButton.getAttribute('aria-busy'),
      'true',
      'leave admin loading aria-busy',
    )
    release()
    const response = await responsePromise
    assertEqual(response.status(), 204, 'leave admin status')
  } finally {
    release()
    await page.unroute('**/api/admin/session')
  }
  await page.waitForURL((url) => url.pathname === '/notes')
  assertPath(page, '/notes', 'notes path after leaving admin')
  await waitVisible(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading after leaving admin',
  )
}
