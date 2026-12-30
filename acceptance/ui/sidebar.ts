import type { Page, Response } from 'playwright'
import { waitVisible } from '../assertions'
import { messages } from '../config'

export const MOBILE_BREAKPOINT = 768
export const CHANGE_PASSWORD_PATH = '/change-password'

export function isMobileViewport(page: Page): boolean {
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
