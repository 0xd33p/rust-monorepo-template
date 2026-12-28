import type { Page } from 'playwright'
import {
  assertCount,
  assertFontSize,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../../assertions'
import {
  messages,
  templatePermissionCodes,
  type Viewport,
} from '../../../config'
import { productConfig } from '../../../product/config'
import {
  assertDescribedByText,
  assertDesignButton,
  assertDesignCheckboxLabel,
  assertDesignField,
} from '../../../ui'
import { roleItem } from './items'

export async function openAdminScreen(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
): Promise<void> {
  await scenario.step(
    'opens the admin roles screen with permissions and built-in roles',
    async () => {
      await openAdminPanel(page)
      await assertDesignButton(
        page.getByRole('button', {
          name: productConfig.homeLinkLabel,
          exact: true,
        }),
        'leave admin button',
      )
      await assertDesignButton(
        page.getByRole('button', { name: 'Đăng xuất', exact: true }),
        'admin sign out button',
      )
      const roleNameInput = page.getByLabel(messages.adminRoleNameLabel, {
        exact: true,
      })
      const roleNameLabel = page
        .getByText(messages.adminRoleNameLabel, { exact: true })
        .first()
      await assertDesignField(roleNameInput, roleNameLabel, 'role name input')
      await assertFontSize(
        page.getByText(messages.adminRoleNameHint, { exact: true }),
        '13px',
        'role name description design-system size',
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
      await assertDesignCheckboxLabel(
        permissionGroup.getByText('Xem giám sát', { exact: true }),
        'permission checkbox label',
      )
      await assertDesignButton(
        page.getByRole('button', {
          name: messages.adminCreateSubmit,
          exact: true,
        }),
        'role submit',
      )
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
