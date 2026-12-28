import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertFontSize,
  assertText,
  waitVisible,
  type Scenario,
} from '../../../assertions'
import { acceptancePassword, messages, type Viewport } from '../../../config'
import { removeOwnerRoles, restoreOwnerAdminRole } from '../../../database'
import {
  adminSignOut,
  openRegister,
  registerAndWait,
  signOut,
  signInAtAdminPortal,
  waitForAlert,
} from '../../../ui'
import {
  assertDescribedByText,
  assertDesignButton,
  assertDesignCheckboxLabel,
  assertDesignField,
} from '../design-system'
import { openAdminUsers, signInAs, userItem } from '../session'
import {
  findUser,
  findUserWithLoading,
  saveUserRoles,
  saveUserRolesWithLoading,
  searchUser,
} from './actions'

export async function runUserAssignmentSteps(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
  targetEmail: string,
): Promise<void> {
  await scenario.step('prepares a member User and returns to admin', async () => {
    await adminSignOut(page)
    await openRegister(page)
    await registerAndWait(page, targetEmail, acceptancePassword)
    await signOut(page)
    await signInAtAdminPortal(page, adminEmail, acceptancePassword)
    await openAdminUsers(page)
  })

  await scenario.step(
    'shows design-system user search controls and validation ARIA',
    async () => {
      const searchInput = page.getByLabel(messages.adminUserSearchLabel, {
        exact: true,
      })
      await assertDesignField(
        searchInput,
        page.getByText(messages.adminUserSearchLabel, { exact: true }).first(),
        'user search input',
      )
      await assertDesignButton(
        page.getByRole('button', {
          name: messages.adminUserSearchSubmit,
          exact: true,
        }),
        'user search submit',
      )
      const response = await searchUser(page, '')
      await assertEqual(response.status(), 422, 'empty user search status')
      await waitForAlert(
        page,
        messages.adminUserSearchRequired,
        'empty user search error',
      )
      assertEqual(
        await searchInput.getAttribute('aria-invalid'),
        'true',
        'empty user search aria-invalid',
      )
      await assertDescribedByText(
        searchInput,
        messages.adminUserSearchRequired,
        'empty user search describedby',
      )
      const errorAlert = page
        .getByRole('alert')
        .filter({ hasText: messages.adminUserSearchRequired })
      await assertText(
        errorAlert,
        messages.adminUserSearchRequired,
        'user search error alert',
      )
      await assertFontSize(
        errorAlert,
        '13px',
        'user search error design-system size',
      )
    },
  )

  await scenario.step('searches Users by email and assigns the Admin role', async () => {
    const { response: searchResponse, item } = await findUserWithLoading(
      page,
      targetEmail.toUpperCase(),
      targetEmail,
      'searched user heading',
    )
    await assertEqual(searchResponse.status(), 200, 'user search status')
    const member = item.getByRole('checkbox', { name: /Member/ })
    const admin = item.getByRole('checkbox', { name: /Admin/ })
    await assertEqual(await member.isChecked(), true, 'member role checked')
    await assertEqual(await admin.isChecked(), false, 'admin role unchecked')
    await assertDesignCheckboxLabel(
      item.getByText('Member', { exact: true }),
      'role checkbox label',
    )
    await assertCount(
      item.getByText(messages.adminOwnerBadge, { exact: true }),
      0,
      'owner badge for member',
    )

    await admin.check()
    await assertDesignButton(
      item.getByRole('button', {
        name: messages.adminSaveRoles,
        exact: true,
      }),
      'save user roles button',
    )
    const saveResponse = await saveUserRolesWithLoading(page, targetEmail)
    await assertEqual(saveResponse.status(), 200, 'save user roles status')
    await waitVisible(
      item.getByText(messages.adminUserSaved, { exact: true }),
      'saved user roles status',
    )
    await scenario.screenshot(page, `admin-${viewport.label}-user-assigned`)
  })

  await scenario.step('applies the assigned role on the target User next request', async () => {
    await adminSignOut(page)
    await signInAs(page, targetEmail)
    await assertCount(
      page.getByRole('link', {
        name: messages.adminNavRoles,
        exact: true,
      }),
      0,
      'admin link for promoted member in Notes',
    )

    await signInAtAdminPortal(page, targetEmail, acceptancePassword)
    await page.waitForURL('**/admin/roles')
    await waitVisible(
      page.getByRole('heading', {
        name: messages.adminRolesHeading,
        exact: true,
      }),
      'promoted member admin roles heading',
    )
    await adminSignOut(page)
    await signInAtAdminPortal(page, adminEmail, acceptancePassword)
    await openAdminUsers(page)
  })

  await scenario.step('rejects removing the protected owner Admin role', async () => {
    const { response: searchResponse, item } = await findUser(
      page,
      adminEmail,
      adminEmail,
      'owner user heading',
    )
    await assertEqual(searchResponse.status(), 200, 'owner search status')
    await assertText(
      item.getByText(messages.adminOwnerBadge, { exact: true }),
      messages.adminOwnerBadge,
      'owner badge',
    )
    const admin = item.getByRole('checkbox', { name: /Admin/ })
    await admin.uncheck()
    const rejected = await saveUserRoles(page, adminEmail)
    await assertEqual(rejected.status(), 409, 'owner demotion status')
    await waitForAlert(
      page,
      messages.adminProtectedOwnerError,
      'protected owner error',
    )
    await scenario.screenshot(page, `admin-${viewport.label}-owner-rejected`)
  })

  await scenario.step('rejects removing the final roles:manage assignment under lock', async () => {
    await removeOwnerRoles()
    try {
      await adminSignOut(page)
      await signInAtAdminPortal(page, targetEmail, acceptancePassword)
      await openAdminUsers(page)
      const { response: searchResponse, item } = await findUser(
        page,
        targetEmail,
        targetEmail,
        'last-admin user heading',
      )
      await assertEqual(searchResponse.status(), 200, 'last-admin search status')
      const admin = item.getByRole('checkbox', { name: /Admin/ })
      await assertEqual(await admin.isChecked(), true, 'last-admin role checked')
      await admin.uncheck()
      const rejected = await saveUserRoles(page, targetEmail)
      await assertEqual(rejected.status(), 409, 'last admin demotion status')
      await waitForAlert(page, messages.adminLastAdminError, 'last admin error')
      await scenario.screenshot(
        page,
        `admin-${viewport.label}-last-admin-rejected`,
      )
    } finally {
      await restoreOwnerAdminRole()
    }

    const revoked = await saveUserRoles(page, targetEmail)
    await assertEqual(revoked.status(), 200, 'revoke target admin status')
    const item = userItem(page, targetEmail)
    await waitVisible(
      item.getByText(messages.adminUserSaved, { exact: true }),
      'revoked user roles status',
    )
  })
}
