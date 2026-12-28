import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertText,
  waitVisible,
  type Scenario,
} from '../../assertions'
import {
  acceptancePassword,
  messages,
  type Viewport,
} from '../../config'
import { removeOwnerRoles, restoreOwnerAdminRole } from '../../database'
import {
  adminSignOut,
  openRegister,
  registerAndWait,
  signOut,
  signInAtAdminPortal,
  waitForAlert,
} from '../../ui'
import { openAdminUsers, signInAs, userItem } from './session'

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

  await scenario.step('searches Users by email and assigns the Admin role', async () => {
    const { response: searchResponse, item } = await findUser(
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
    await assertCount(
      item.getByText(messages.adminOwnerBadge, { exact: true }),
      0,
      'owner badge for member',
    )

    await admin.check()
    const saveResponse = await saveUserRoles(page, targetEmail)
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

async function findUser(
  page: Page,
  email: string,
  expectedEmail: string,
  headingLabel: string,
): Promise<{ response: Response; item: ReturnType<typeof userItem> }> {
  const response = await searchUser(page, email)
  const item = userItem(page, expectedEmail)
  await waitVisible(
    item.getByRole('heading', { name: expectedEmail, exact: true }),
    headingLabel,
  )
  return { response, item }
}

async function searchUser(page: Page, email: string): Promise<Response> {
  await page
    .getByLabel(messages.adminUserSearchLabel, { exact: true })
    .fill(email)
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname === '/api/users',
  )
  await page
    .getByRole('button', { name: messages.adminUserSearchSubmit, exact: true })
    .click()
  return responsePromise
}

async function saveUserRoles(page: Page, email: string): Promise<Response> {
  const item = userItem(page, email)
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname.startsWith('/api/users/') &&
      new URL(response.url()).pathname.endsWith('/roles'),
  )
  await item
    .getByRole('button', { name: messages.adminSaveRoles, exact: true })
    .click()
  return responsePromise
}
