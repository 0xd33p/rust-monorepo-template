import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  waitVisible,
} from '../assertions'
import { messages, type Viewport } from '../config'
import { productConfig } from '../product/config'

const MOBILE_BREAKPOINT = 768

function isMobileViewport(page: Page): boolean {
  const viewport = page.viewportSize()
  return viewport !== null && viewport.width < MOBILE_BREAKPOINT
}

export function sidebarTrigger(page: Page) {
  return page.getByRole('button', {
    name: messages.sidebarToggleLabel,
    exact: true,
  })
}

export function mobileSidebar(page: Page) {
  return page.locator('[data-slot="sidebar"][data-mobile="true"]')
}

export function desktopSidebar(page: Page) {
  return page.locator('[data-slot="sidebar-container"]')
}

export function productNavigation(page: Page) {
  return page.getByRole('navigation', {
    name: messages.productNavLabel,
    exact: true,
  })
}

export function userMenu(page: Page) {
  return page.getByRole('menu')
}

export function userMenuAction(page: Page, name: string) {
  return userMenu(page).getByRole('menuitem', { name, exact: true })
}

export function productNavLabels(): string[] {
  return [...Object.values(productConfig.routeLabels), messages.changeLink]
}

export async function openSidebar(page: Page): Promise<void> {
  if (isMobileViewport(page)) {
    const sheet = mobileSidebar(page)
    if (!(await sheet.first().isVisible().catch(() => false))) {
      const trigger = sidebarTrigger(page)
      await waitVisible(trigger, 'sidebar trigger')
      await trigger.click()
    }
    await waitVisible(mobileSidebar(page), 'mobile sidebar sheet')
    return
  }
  await waitVisible(desktopSidebar(page), 'desktop sidebar')
}

export async function closeSidebar(page: Page): Promise<void> {
  if (!isMobileViewport(page)) {
    return
  }
  const sheet = mobileSidebar(page)
  if (!(await sheet.first().isVisible().catch(() => false))) {
    return
  }
  await page.keyboard.press('Escape')
  await sheet.first().waitFor({ state: 'hidden' })
}

export async function openUserMenu(page: Page): Promise<void> {
  const menu = userMenu(page)
  if (await menu.isVisible().catch(() => false)) {
    return
  }
  await openSidebar(page)
  const trigger = page.getByRole('button', {
    name: messages.userMenuLabel,
    exact: true,
  })
  await waitVisible(trigger, 'user menu trigger')
  await trigger.click()
  await waitVisible(menu, 'user menu')
}

export async function closeUserMenu(page: Page): Promise<void> {
  const menu = userMenu(page)
  if (!(await menu.isVisible().catch(() => false))) {
    return
  }
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
}

export async function assertNoAdminNavigation(page: Page): Promise<void> {
  await assertCount(
    page.getByRole('navigation', {
      name: messages.adminNavLabel,
      exact: true,
    }),
    0,
    'admin navigation',
  )
  for (const name of [
    messages.adminNavRoles,
    messages.adminNavUsers,
    messages.monitoringNav,
  ]) {
    await assertCount(
      page.getByRole('link', { name, exact: true }),
      0,
      `admin link ${name}`,
    )
  }
  await assertCount(
    page.getByRole('button', {
      name: messages.adminNavRoles,
      exact: true,
    }),
    0,
    'admin button',
  )
}

export async function signOutFromUserMenu(page: Page): Promise<Response> {
  await openUserMenu(page)
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === '/api/auth/logout',
  )
  await userMenuAction(page, messages.signOut).click()
  return responsePromise
}

export async function assertSignedInEmail(
  page: Page,
  email: string,
  label = 'signed-in email',
): Promise<void> {
  if (isMobileViewport(page)) {
    await openSidebar(page)
    await waitVisible(page.getByText(email, { exact: true }), label)
    await closeSidebar(page)
    return
  }
  await waitVisible(page.getByText(email, { exact: true }), label)
}

export interface SharedLayoutOptions {
  email: string
  navLabels: readonly string[]
  navLabel?: string
  brandName?: string
  brandLogo?: string
}

async function assertSidebarContents(
  page: Page,
  sidebar: ReturnType<typeof mobileSidebar>,
  options: SharedLayoutOptions,
): Promise<void> {
  const navLabel = options.navLabel ?? messages.productNavLabel
  const brandName = options.brandName ?? productConfig.name
  const brandLogo = options.brandLogo ?? productConfig.logo
  const brandLink = sidebar.getByRole('link', {
    name: brandName,
    exact: true,
  })
  await waitVisible(brandLink, 'sidebar brand link')
  await waitVisible(
    sidebar.locator(`img[src="${brandLogo}"]`),
    'sidebar brand logo',
  )
  const nav = sidebar.getByRole('navigation', {
    name: navLabel,
    exact: true,
  })
  await waitVisible(nav, 'sidebar navigation landmark')
  for (const label of options.navLabels) {
    await waitVisible(
      nav.getByRole('link', { name: label, exact: true }),
      `sidebar navigation link ${label}`,
    )
  }
  const changePassword = nav.getByRole('link', {
    name: messages.changeLink,
    exact: true,
  })
  assertEqual(
    await changePassword.getAttribute('href'),
    '/change-password',
    'sidebar change password href',
  )
  await assertNoAdminNavigation(page)
}

export async function assertSharedSignedInLayout(
  page: Page,
  viewport: Viewport,
  options: SharedLayoutOptions,
): Promise<void> {
  const header = page.locator('[data-slot="site-header"]')
  await waitVisible(header, 'site header')
  const trigger = sidebarTrigger(page)
  await waitVisible(trigger, 'sidebar trigger')
  assertEqual(
    await trigger.getAttribute('aria-label'),
    messages.sidebarToggleLabel,
    'sidebar trigger accessible name',
  )

  if (viewport.label === '390') {
    const sheet = mobileSidebar(page)
    if (await sheet.first().isVisible().catch(() => false)) {
      await sheet.first().waitFor({ state: 'hidden' })
    }
    assertEqual(
      (await sheet.count()) === 0 || !(await sheet.first().isVisible()),
      true,
      'mobile sidebar starts closed',
    )
    await openSidebar(page)
    await waitVisible(sheet, 'mobile sidebar sheet')
    await assertSidebarContents(page, sheet, options)
  } else {
    await assertCount(mobileSidebar(page), 0, 'mobile sidebar on desktop')
    const sidebar = desktopSidebar(page)
    await waitVisible(sidebar, 'desktop sidebar')
    await assertSidebarContents(page, sidebar, options)
  }

  await openUserMenu(page)
  const menu = userMenu(page)
  await waitVisible(
    menu.getByText(options.email, { exact: true }),
    'user menu email',
  )
  const changePassword = userMenuAction(page, messages.changeLink)
  await waitVisible(changePassword, 'user menu change password')
  assertEqual(
    await changePassword.getAttribute('href'),
    '/change-password',
    'user menu change password href',
  )
  await waitVisible(
    userMenuAction(page, messages.signOut),
    'user menu sign out',
  )
  await closeUserMenu(page)
  await closeSidebar(page)
}
