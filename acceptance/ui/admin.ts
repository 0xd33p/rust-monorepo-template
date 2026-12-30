import type { Page, Response } from 'playwright'
import { assertCount, assertEqual, waitVisible } from '../assertions'
import { baseUrl, messages } from '../config'
import {
  openUserMenu,
  userMenuAction,
  withAdminSidebar,
} from './sidebar'

export async function openAdminPortal(page: Page): Promise<void> {
  await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' })
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminLoginHeading,
      exact: true,
    }),
    'admin login heading',
  )
}

export async function fillAdminLoginForm(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
}

export async function submitAdminLogin(page: Page): Promise<Response> {
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/admin/session',
  )
  await page
    .getByRole('button', { name: messages.adminLoginSubmit, exact: true })
    .click()
  return responsePromise
}

export async function waitForAdminArea(page: Page): Promise<void> {
  await waitVisible(
    page.locator('[data-slot="site-header"]'),
    'admin site header',
  )
  await withAdminSidebar(page, async (nav) => {
    await waitVisible(nav, 'admin navigation')
  })
}

export async function signInAtAdminPortal(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await openAdminPortal(page)
  await fillAdminLoginForm(page, email, password)
  const response = await submitAdminLogin(page)
  assertEqual(response.status(), 200, 'admin login status')
  await waitForAdminArea(page)
}

export async function adminSignOut(page: Page): Promise<void> {
  await openUserMenu(page)
  await userMenuAction(page, messages.signOut).click()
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
