import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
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
  fillAdminLoginForm,
  fillLoginForm,
  openAdminPortal,
  openApp,
  submitAdminLogin,
  submitLogin,
  waitForAdminArea,
  waitForAlert,
  waitForSignedIn,
} from '../../ui'

export async function signInAs(page: Page, email: string): Promise<void> {
  await openApp(page)
  await fillLoginForm(page, email, acceptancePassword)
  await submitLogin(page)
  await waitForSignedIn(page, email)
}

export async function signInAsAdmin(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
): Promise<void> {
  await scenario.step(
    'signs in to Notes without exposing an admin entry',
    async () => {
      await signInAs(page, adminEmail)
      await assertCount(
        page.getByRole('link', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        0,
        'roles link in Notes',
      )
      await assertCount(
        page.getByRole('link', {
          name: messages.adminNavUsers,
          exact: true,
        }),
        0,
        'users link in Notes',
      )
      await assertCount(
        page.getByRole('link', {
          name: messages.monitoringNav,
          exact: true,
        }),
        0,
        'monitoring link in Notes',
      )
      await assertCount(
        page.getByRole('button', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        0,
        'admin button in Notes',
      )
      const statuses = await page.evaluate(async () => {
        const roles = await fetch('/api/roles', { credentials: 'same-origin' })
        const overview = await fetch('/api/monitoring/overview', {
          credentials: 'same-origin',
        })
        const session = await fetch('/api/admin/session', {
          credentials: 'same-origin',
        })
        return [roles.status, overview.status, session.status]
      })
      assertEqual(statuses[0], 401, 'roles request from Notes session')
      assertEqual(statuses[1], 401, 'overview request from Notes session')
      assertEqual(statuses[2], 401, 'admin session request from Notes session')
    },
  )

  await scenario.step(
    'requires a fresh admin login at /admin',
    async () => {
      await openAdminPortal(page)
      const loginButton = page.getByRole('button', {
        name: messages.adminLoginSubmit,
        exact: true,
      })
      assertEqual(
        await loginButton.evaluate(
          (element) => getComputedStyle(element).fontWeight,
        ),
        '700',
        'admin login button design-system weight',
      )
      assertEqual(
        await page
          .getByLabel('Email', { exact: true })
          .evaluate((element) => getComputedStyle(element).fontSize),
        '15px',
        'admin login input design-system size',
      )
      await assertText(
        page.getByText(messages.adminLoginDescription, { exact: true }),
        messages.adminLoginDescription,
        'admin login description',
      )
      await assertCount(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        0,
        'admin roles heading before login',
      )
      await scenario.screenshot(page, `admin-${viewport.label}-login`)

      await fillAdminLoginForm(page, adminEmail, 'wrong password 123456')
      const wrong = await submitAdminLogin(page)
      assertEqual(wrong.status(), 401, 'admin login wrong password status')
      await waitForAlert(
        page,
        messages.invalidCredentials,
        'admin login error',
      )
      await assertPath(page, '/admin', 'admin login stays at /admin')

      await fillAdminLoginForm(page, adminEmail, acceptancePassword)
      const login = await submitAdminLogin(page)
      assertEqual(login.status(), 200, 'admin login status')
      await waitForAdminArea(page)
      await page.waitForURL('**/admin/roles')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        'admin roles heading after login',
      )
      await assertPath(page, '/admin/roles', 'admin landing path')
    },
  )
}

export async function openAdminScreen(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
): Promise<void> {
  await scenario.step(
    'opens the admin roles screen with permissions and built-in roles',
    async () => {
      await openAdminPanel(page)
      await scenario.screenshot(page, `admin-${viewport.label}-overview`)
    },
  )
}

export async function openAdminPanel(page: Page): Promise<void> {
  await page
    .getByRole('link', { name: messages.adminNavRoles, exact: true })
    .click()
  await page.waitForURL('**/admin/roles')
  await assertPath(page, '/admin/roles', 'admin roles path')
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminRolesPageHeading,
      exact: true,
    }),
    'admin roles page heading',
  )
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

export async function openAdminUsers(page: Page): Promise<void> {
  await page
    .getByRole('link', { name: messages.adminNavUsers, exact: true })
    .click()
  await page.waitForURL('**/admin/users')
  await assertPath(page, '/admin/users', 'admin users path')
  await waitVisible(
    page.getByRole('heading', {
      name: messages.adminUsersPageHeading,
      exact: true,
    }),
    'admin users heading',
  )
  await waitVisible(
    page.getByLabel(messages.adminUserSearchLabel, { exact: true }),
    'admin user search input',
  )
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
