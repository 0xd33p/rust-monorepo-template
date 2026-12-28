import type { Page } from 'playwright'
import {
  assertCount,
  assertText,
  waitVisible,
  type Scenario,
} from '../../assertions'
import {
  acceptancePassword,
  messages,
  permissionCatalogueCodes,
  type Viewport,
} from '../../config'
import {
  fillLoginForm,
  openApp,
  submitLogin,
  switchToLogin,
  waitForSignedIn,
} from '../../ui'

export async function signInAs(page: Page, email: string): Promise<void> {
  await openApp(page)
  await switchToLogin(page)
  await fillLoginForm(page, email, acceptancePassword)
  await submitLogin(page)
  await waitForSignedIn(page, email)
}

export async function signInAsAdmin(
  scenario: Scenario,
  page: Page,
  adminEmail: string,
): Promise<void> {
  await scenario.step('signs in as the onboarded admin', async () => {
    await signInAs(page, adminEmail)
    await waitVisible(
      page.getByRole('button', { name: messages.adminNav, exact: true }),
      'admin nav button',
    )
  })
}

export async function openAdminScreen(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
): Promise<void> {
  await scenario.step(
    'opens the admin screen with permissions and built-in roles',
    async () => {
      await openAdminPanel(page)
      await scenario.screenshot(page, `admin-${viewport.label}-overview`)
    },
  )
}

export async function openAdminPanel(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: messages.adminNav, exact: true })
    .click()
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminRolesHeading,
      exact: true,
    }),
    'admin roles heading',
  )
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminPermissionsHeading,
      exact: true,
    }),
    'admin permissions heading',
  )
  for (const code of permissionCatalogueCodes) {
    await waitVisible(
      page.getByText(code, { exact: true }).first(),
      `permission ${code}`,
    )
  }
  await waitVisible(
    page.getByText(messages.adminMonitoringReadLabel, { exact: true }),
    'monitoring read label',
  )
  for (const name of ['Admin', 'Member']) {
    const item = roleItem(page, name)
    await waitVisible(
      item.getByRole('heading', { name, exact: true }),
      `${name} role`,
    )
    await assertText(
      item.getByText(messages.adminBuiltinBadge, { exact: true }),
      messages.adminBuiltinBadge,
      `${name} built-in badge`,
    )
    await assertCount(
      item.getByRole('button', { name: 'Sửa', exact: true }),
      0,
      `${name} edit controls`,
    )
    await assertCount(
      item.getByRole('button', { name: 'Xóa', exact: true }),
      0,
      `${name} delete controls`,
    )
  }
}

export function roleItem(page: Page, name: string) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
}

export function userItem(page: Page, email: string) {
  return page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: email, exact: true }) })
}
