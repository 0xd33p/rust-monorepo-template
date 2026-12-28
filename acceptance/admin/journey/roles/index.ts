import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertFontSize,
  assertInputValue,
  assertText,
  waitDetached,
  waitVisible,
  type Scenario,
} from '../../../assertions'
import { messages, type Viewport } from '../../../config'
import { waitForAlert } from '../../../ui'
import { assertDescribedByText, assertDesignButton } from '../design-system'
import { roleItem } from '../session'
import {
  confirmRoleDeleteWithLoading,
  submitRoleCreateWithLoading,
  submitRoleForm,
  togglePermission,
} from './form'

export async function runRoleManagementSteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const originalName = `Biên tập ${viewport.label} ${runId}`
  const updatedName = `Biên tập viên ${viewport.label} ${runId}`

  await scenario.step(
    'shows Vietnamese role-name validation and keeps the input',
    async () => {
      await page
        .getByLabel(messages.adminRoleNameLabel, { exact: true })
        .fill('   ')
      const response = await submitRoleForm(
        page,
        'POST',
        '/api/roles',
        messages.adminCreateSubmit,
      )
      await assertEqual(response.status(), 422, 'invalid role name status')
      await waitForAlert(
        page,
        messages.adminInvalidRoleName,
        'invalid role name error',
      )
      const roleNameInput = page.getByLabel(messages.adminRoleNameLabel, {
        exact: true,
      })
      await assertInputValue(
        roleNameInput,
        '   ',
        'invalid role name preserved',
      )
      assertEqual(
        await roleNameInput.getAttribute('aria-invalid'),
        'true',
        'invalid role name aria-invalid',
      )
      await assertDescribedByText(
        roleNameInput,
        `${messages.adminRoleNameHint} | ${messages.adminInvalidRoleName}`,
        'invalid role name describedby',
      )
      const errorAlert = page
        .getByRole('alert')
        .filter({ hasText: messages.adminInvalidRoleName })
      await assertText(
        errorAlert,
        messages.adminInvalidRoleName,
        'role name error alert',
      )
      await assertFontSize(
        errorAlert,
        '13px',
        'role name error design-system size',
      )
    },
  )

  await scenario.step('creates a custom role with selected permissions', async () => {
    await page
      .getByLabel(messages.adminRoleNameLabel, { exact: true })
      .fill(`  ${originalName}  `)
    await togglePermission(page, 'monitoring:read', true)
    await togglePermission(page, 'notes:read', true)
    await togglePermission(page, 'notes:update', true)
    const response = await submitRoleCreateWithLoading(page)
    await assertEqual(response.status(), 201, 'create role status')
    const item = roleItem(page, originalName)
    await waitVisible(
      item.getByRole('heading', { name: originalName, exact: true }),
      'created role heading',
    )
    await assertText(
      item.getByText(messages.adminCustomBadge, { exact: true }),
      messages.adminCustomBadge,
      'custom role badge',
    )
    await waitVisible(
      item.getByText('monitoring:read', { exact: true }),
      'created role monitoring permission',
    )
    await waitVisible(
      item.getByText('notes:read', { exact: true }),
      'created role read permission',
    )
    await waitVisible(
      item.getByText('notes:update', { exact: true }),
      'created role update permission',
    )
    await assertDesignButton(
      item.getByRole('button', { name: 'Sửa', exact: true }),
      'role edit button',
      'sm',
    )
    await assertDesignButton(
      item.getByRole('button', { name: 'Xóa', exact: true }),
      'role delete button',
      'sm',
    )
    await scenario.screenshot(page, `admin-${viewport.label}-role-created`)
  })

  await scenario.step('edits the custom role name and permissions', async () => {
    const item = roleItem(page, originalName)
    await item.getByRole('button', { name: 'Sửa', exact: true }).click()
    await waitVisible(
      page.getByRole('heading', { name: 'Sửa vai trò', exact: true }),
      'edit role heading',
    )
    await assertInputValue(
      page.getByLabel(messages.adminRoleNameLabel, { exact: true }),
      originalName,
      'edit role name prefilled',
    )
    await page
      .getByLabel(messages.adminRoleNameLabel, { exact: true })
      .fill(updatedName)
    await togglePermission(page, 'notes:create', true)
    await togglePermission(page, 'notes:update', false)
    const response = await submitRoleForm(
      page,
      'PUT',
      '/api/roles/',
      messages.adminUpdateSubmit,
    )
    await assertEqual(response.status(), 200, 'update role status')
    await waitDetached(
      page.getByRole('heading', { name: originalName, exact: true }),
      'old role heading',
    )
    const updated = roleItem(page, updatedName)
    await waitVisible(
      updated.getByRole('heading', { name: updatedName, exact: true }),
      'updated role heading',
    )
    await waitVisible(
      updated.getByText('notes:create', { exact: true }),
      'updated role create permission',
    )
    await waitVisible(
      updated.getByText('monitoring:read', { exact: true }),
      'updated role monitoring permission',
    )
    await waitVisible(
      updated.getByText('notes:read', { exact: true }),
      'updated role read permission',
    )
    await assertCount(
      updated.getByText('notes:update', { exact: true }),
      0,
      'updated role removed update permission',
    )
    await scenario.screenshot(page, `admin-${viewport.label}-role-edited`)
  })

  await scenario.step('deletes the custom role after confirmation', async () => {
    const item = roleItem(page, updatedName)
    await item.getByRole('button', { name: 'Xóa', exact: true }).click()
    await waitVisible(
      item.getByText(messages.adminDeleteConfirm, { exact: true }),
      'role delete confirmation',
    )
    await item.getByRole('button', { name: 'Hủy', exact: true }).click()
    await waitDetached(
      item.getByText(messages.adminDeleteConfirm, { exact: true }),
      'cancelled role delete confirmation',
    )
    await waitVisible(
      item.getByRole('button', { name: 'Xóa', exact: true }),
      'role delete button after cancel',
    )
    await item.getByRole('button', { name: 'Xóa', exact: true }).click()
    await waitVisible(
      item.getByText(messages.adminDeleteConfirm, { exact: true }),
      'role delete confirmation after cancel',
    )
    await assertDesignButton(
      item.getByRole('button', {
        name: messages.adminConfirmDelete,
        exact: true,
      }),
      'role confirm delete button',
      'sm',
    )
    await assertDesignButton(
      item.getByRole('button', { name: 'Hủy', exact: true }),
      'role delete cancel button',
      'sm',
    )
    const response = await confirmRoleDeleteWithLoading(page, updatedName)
    await assertEqual(response.status(), 204, 'delete role status')
    await waitDetached(
      page.getByRole('heading', { name: updatedName, exact: true }),
      'deleted role heading',
    )
    await scenario.screenshot(page, `admin-${viewport.label}-role-deleted`)
  })
}
