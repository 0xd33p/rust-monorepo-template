import type { Page, Response } from 'playwright'
import {
  assertEqual,
  assertPath,
  waitDetached,
  waitVisible,
} from '../../assertions'
import { messages } from '../config'
import { assertLoadingButton } from '../../ui'

export async function failSignOutWithLoading(page: Page): Promise<Response> {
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
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/auth/logout',
    )
    await page
      .getByRole('button', { name: messages.signOut, exact: true })
      .click()
    await assertLoadingButton(
      page.getByRole('button', {
        name: messages.signOutLoading,
        exact: true,
      }),
      'notes sign out loading button',
    )
    release()
    const response = await responsePromise
    assertEqual(response.status(), 500, 'notes sign out failure status')
    return response
  } finally {
    release()
    await page.unroute('**/api/auth/logout')
  }
}

export async function signOutNotesWithLoading(page: Page): Promise<void> {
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
      .getByRole('button', { name: messages.signOut, exact: true })
      .click()
    await assertLoadingButton(
      page.getByRole('button', {
        name: messages.signOutLoading,
        exact: true,
      }),
      'notes sign out loading button',
    )
    release()
    const response = await responsePromise
    assertEqual(response.status(), 204, 'notes sign out status')
  } finally {
    release()
    await page.unroute('**/api/auth/logout')
  }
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
