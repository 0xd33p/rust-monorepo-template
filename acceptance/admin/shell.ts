import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  waitVisible,
} from '../assertions'
import { messages } from '../config'
import { productConfig } from '../product/config'
import {
  assertLoadingButton,
  closeUserMenu,
  openUserMenu,
  userMenuAction,
} from '../ui'

export async function failAdminSignOutWithLoading(page: Page): Promise<void> {
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/auth/logout', async (route) => {
    if (route.request().method() === 'POST') {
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
    await openUserMenu(page)
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/auth/logout',
    )
    await userMenuAction(page, messages.signOut).click()
    await assertLoadingButton(
      userMenuAction(page, messages.signOutLoading),
      'admin sign out loading menu item',
    )
    release()
    const response = await responsePromise
    assertEqual(response.status(), 500, 'admin sign out failure status')
  } finally {
    release()
    await page.unroute('**/api/auth/logout')
  }
  await waitVisible(
    page.getByRole('menu').getByRole('alert').filter({
      hasText: messages.serverError,
    }),
    'admin sign out error alert',
  )
  await waitVisible(
    userMenuAction(page, messages.signOut),
    'admin sign out action after failure',
  )
  await closeUserMenu(page)
}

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
    await openUserMenu(page)
    const responsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/auth/logout',
    )
    await userMenuAction(page, messages.signOut).click()
    await assertLoadingButton(
      userMenuAction(page, messages.signOutLoading),
      'admin sign out loading menu item',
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
  await assertCount(
    page.getByRole('navigation', {
      name: messages.adminNavLabel,
      exact: true,
    }),
    0,
    'admin navigation after sign-out',
  )
}

export async function leaveAdminToHomeWithLoading(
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
      .getByRole('button', {
        name: productConfig.homeLinkLabel,
        exact: true,
      })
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
  await page.waitForURL((url) => url.pathname === productConfig.homePath)
  assertPath(page, productConfig.homePath, 'home path after leaving admin')
}

export async function failLeaveAdminWithLoading(
  page: Page,
): Promise<void> {
  const currentPath = new URL(page.url()).pathname
  let release: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/admin/session', async (route) => {
    if (route.request().method() === 'DELETE') {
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
        response.request().method() === 'DELETE' &&
        new URL(response.url()).pathname === '/api/admin/session',
    )
    await page
      .getByRole('button', {
        name: productConfig.homeLinkLabel,
        exact: true,
      })
      .click()
    const loadingButton = page.getByRole('button', {
      name: 'Đang rời…',
      exact: true,
    })
    await assertLoadingButton(loadingButton, 'leave admin loading button')
    release()
    const response = await responsePromise
    assertEqual(response.status(), 500, 'leave admin failure status')
  } finally {
    release()
    await page.unroute('**/api/admin/session')
  }
  const alert = page
    .getByRole('alert')
    .filter({ hasText: messages.serverError })
  await waitVisible(alert, 'leave admin error alert')
  assertPath(page, currentPath, 'leave admin error keeps admin path')
  const retry = page.getByRole('button', {
    name: productConfig.homeLinkLabel,
    exact: true,
  })
  await waitVisible(retry, 'leave admin button after failure')
  assertEqual(await retry.isDisabled(), false, 'leave admin retry enabled')
}
