import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  waitVisible,
} from '../assertions'
import { messages } from '../config'
import { productConfig } from '../product/config'
import {
  CHANGE_PASSWORD_PATH,
  closeSidebar,
  closeUserMenu,
  desktopSidebar,
  isMobileViewport,
  mobileSidebar,
  openSidebar,
  openUserMenu,
  sidebarTrigger,
  userMenu,
  userMenuAction,
} from './sidebar'

export function productNavLabels(): string[] {
  return [...Object.values(productConfig.routeLabels), messages.changeLink]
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
  await waitVisible(
    sidebar.getByRole('link', { name: brandName, exact: true }),
    'sidebar brand link',
  )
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
  assertEqual(
    await nav
      .getByRole('link', { name: messages.changeLink, exact: true })
      .getAttribute('href'),
    CHANGE_PASSWORD_PATH,
    'sidebar change password href',
  )
  await assertNoAdminNavigation(page)
}

async function assertUserMenu(
  page: Page,
  options: SharedLayoutOptions,
): Promise<void> {
  await waitVisible(
    userMenu(page).getByText(options.email, { exact: true }),
    'user menu email',
  )
  const changePassword = userMenuAction(page, messages.changeLink)
  await waitVisible(changePassword, 'user menu change password')
  assertEqual(
    await changePassword.getAttribute('href'),
    CHANGE_PASSWORD_PATH,
    'user menu change password href',
  )
  await waitVisible(userMenuAction(page, messages.signOut), 'user menu sign out')
}

export async function assertSharedSignedInLayout(
  page: Page,
  options: SharedLayoutOptions,
): Promise<void> {
  await waitVisible(page.locator('[data-slot="site-header"]'), 'site header')
  const trigger = sidebarTrigger(page)
  await waitVisible(trigger, 'sidebar trigger')
  assertEqual(
    await trigger.getAttribute('aria-label'),
    messages.sidebarToggleLabel,
    'sidebar trigger accessible name',
  )

  if (isMobileViewport(page)) {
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
  await assertUserMenu(page, options)
  await closeUserMenu(page)
  await closeSidebar(page)
}
