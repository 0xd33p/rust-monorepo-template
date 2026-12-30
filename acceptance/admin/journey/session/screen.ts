import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../../assertions'
import {
  baseUrl,
  messages,
  templatePermissionCodes,
  type Viewport,
} from '../../../config'
import { productConfig } from '../../../product/config'
import {
  assertDescribedByText,
  assertShadcnBadge,
  assertShadcnButton,
  assertShadcnCheckboxLabel,
  assertShadcnDescription,
  assertShadcnField,
  assertSharedSignedInLayout,
  clickAdminNavLink,
  openUserMenu,
  userMenuAction,
  waitForAdminArea,
} from '../../../ui'
import { roleItem } from './items'

export async function openAdminScreen(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
): Promise<void> {
  await scenario.step(
    'opens the admin roles screen with permissions and built-in roles',
    async () => {
      await assertSharedSignedInLayout(page, {
        email: adminEmail,
        navLabel: messages.adminNavLabel,
        navLabels: [
          messages.adminNavRoles,
          messages.adminNavUsers,
          messages.monitoringNav,
        ],
        expectChangePasswordNav: false,
        expectAdminNavigation: true,
        activeNavLabel: messages.adminNavRoles,
      })
      await assertShadcnButton(
        page.getByRole('button', {
          name: productConfig.homeLinkLabel,
          exact: true,
        }),
        'leave admin button',
      )
      await openAdminPanel(page)
      const roleNameInput = page.getByLabel(messages.adminRoleNameLabel, {
        exact: true,
      })
      const roleNameLabel = page
        .getByText(messages.adminRoleNameLabel, { exact: true })
        .first()
      await assertShadcnField(
        roleNameInput,
        roleNameLabel,
        'role name input',
        viewport.label,
      )
      await assertShadcnDescription(
        page.getByText(messages.adminRoleNameHint, { exact: true }),
        'role name description',
      )
      await assertDescribedByText(
        roleNameInput,
        messages.adminRoleNameHint,
        'role name description wiring',
      )
      const permissionGroup = page.getByRole('group', {
        name: 'Quyền',
        exact: true,
      })
      await waitVisible(
        permissionGroup.getByRole('checkbox', {
          name: /Xem giám sát.*monitoring:read/,
        }),
        'monitoring permission checkbox accessible name',
      )
      await assertShadcnCheckboxLabel(
        permissionGroup.getByText('Xem giám sát', { exact: true }),
        'permission checkbox label',
      )
      await assertShadcnButton(
        page.getByRole('button', {
          name: messages.adminCreateSubmit,
          exact: true,
        }),
        'role submit',
      )
      await waitVisible(
        page.locator('[data-slot="table"]'),
        'permissions table',
      )
      const builtInRole = roleItem(page, 'Admin')
      await assertShadcnBadge(
        builtInRole.getByText(messages.adminBuiltinBadge, { exact: true }),
        'built-in role badge',
      )
      await scenario.screenshot(page, `admin-${viewport.label}-overview`)
    },
  )
}

export async function openAdminPanel(page: Page): Promise<void> {
  await clickAdminNavLink(page, messages.adminNavRoles)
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
  for (const code of [
    ...templatePermissionCodes,
    ...productConfig.permissionCodes,
  ]) {
    await waitVisible(
      page.getByText(code, { exact: true }).first(),
      `permission ${code}`,
    )
  }
  await waitVisible(
    page.getByText(messages.adminMonitoringReadLabel, { exact: true }),
    'monitoring read label',
  )
  for (const label of [
    'Quản lý vai trò và quyền',
    ...Object.values(productConfig.permissionLabels),
  ]) {
    await waitVisible(
      page.getByText(label, { exact: true }).first(),
      `permission label ${label}`,
    )
  }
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

export async function openChangePasswordFromAdminMenu(
  scenario: Scenario,
  page: Page,
): Promise<void> {
  await scenario.step(
    'opens change password from the admin user menu',
    async () => {
      await openUserMenu(page)
      const changePassword = userMenuAction(page, messages.changeLink)
      await waitVisible(changePassword, 'admin user menu change password')
      assertEqual(
        await changePassword.getAttribute('href'),
        '/change-password',
        'admin user menu change password href',
      )
      await changePassword.click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.changeHeading,
          exact: true,
        }),
        'change password heading from admin user menu',
      )
      await assertPath(
        page,
        '/change-password',
        'change password path from admin user menu',
      )
      await page.goto(`${baseUrl}/admin`, { waitUntil: 'domcontentloaded' })
      await waitForAdminArea(page)
      await page.waitForURL('**/admin/roles')
    },
  )
}

export async function openAdminUsers(page: Page): Promise<void> {
  await clickAdminNavLink(page, messages.adminNavUsers)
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
