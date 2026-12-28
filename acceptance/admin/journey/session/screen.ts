import type { Page } from 'playwright'
import {
  assertCount,
  assertFontSize,
  assertFontWeight,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../../assertions'
import {
  messages,
  permissionCatalogueCodes,
  type Viewport,
} from '../../../config'
import { assertDescribedByText, assertDesignButton } from '../design-system'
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
          name: messages.adminBackToNotes,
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
      await assertFontSize(
        roleNameInput,
        '15px',
        'role name input design-system size',
      )
      const roleNameLabel = page
        .getByText(messages.adminRoleNameLabel, { exact: true })
        .first()
      await assertFontSize(
        roleNameLabel,
        '14px',
        'role name label design-system size',
      )
      await assertFontWeight(
        roleNameLabel,
        '700',
        'role name label design-system weight',
      )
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
      await assertFontSize(
        permissionGroup.getByText('Xem giám sát', { exact: true }),
        '14px',
        'permission checkbox label design-system size',
      )
      await assertFontWeight(
        permissionGroup.getByText('Xem giám sát', { exact: true }),
        '500',
        'permission checkbox label design-system weight',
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
