import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertText,
  waitVisible,
  type Scenario,
} from '../assertions'
import { acceptancePassword, messages, type Viewport } from '../config'
import {
  adminSignOut,
  assertDesignButton,
  fillAdminLoginForm,
  fillLoginForm,
  openAdminPortal,
  openApp,
  signInAtAdminPortal,
  submitAdminLogin,
  submitLogin,
  waitForAlert,
  waitForSignedIn,
} from '../ui'
import {
  createRoleAsAdmin,
  fetchOverviewFromPage,
  fetchAnonymousOverviewStatus,
  registerUserViaApi,
  replaceUserRolesAsAdmin,
} from './api'

async function assertForbiddenOverview(page: Page): Promise<void> {
  const response = await fetchOverviewFromPage(page)
  assertEqual(response.status, 403, 'forbidden overview status')
  const body = response.body as { error?: { code?: string } }
  assertEqual(body.error?.code, 'forbidden', 'forbidden overview code')
}

async function assertNoAdminNavigation(page: Page): Promise<void> {
  await assertCount(
    page.getByRole('navigation', {
      name: messages.adminNavLabel,
      exact: true,
    }),
    0,
    'admin navigation',
  )
  await assertCount(
    page.getByRole('link', { name: messages.monitoringNav, exact: true }),
    0,
    'monitoring admin link',
  )
}

async function signInAtNotes(page: Page, email: string): Promise<void> {
  await openApp(page)
  await fillLoginForm(page, email, acceptancePassword)
  await submitLogin(page)
}

export async function runAccessMatrix(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const monitorEmail = `monitor-${viewport.label}-${runId}@example.com`
  const managerEmail = `manager-${viewport.label}-${runId}@example.com`
  const memberEmail = `monitor-member-${viewport.label}-${runId}@example.com`

  await scenario.step(
    'enforces the monitoring permission matrix in the admin area',
    async () => {
      const monitorRole = await createRoleAsAdmin(
        page,
        `Giám sát viên ${viewport.label} ${runId}`,
        ['monitoring:read'],
      )
      const managerRole = await createRoleAsAdmin(
        page,
        `Quản lý vai trò ${viewport.label} ${runId}`,
        ['roles:manage'],
      )
      const monitorUserId = await registerUserViaApi(monitorEmail)
      const managerUserId = await registerUserViaApi(managerEmail)
      await registerUserViaApi(memberEmail)
      await replaceUserRolesAsAdmin(page, monitorUserId, [monitorRole])
      await replaceUserRolesAsAdmin(page, managerUserId, [managerRole])

      const anonymous = await fetchAnonymousOverviewStatus()
      assertEqual(anonymous.status, 401, 'anonymous overview status')
      assertEqual(anonymous.code, 'unauthorized', 'anonymous overview code')

      await adminSignOut(page)
      await signInAtAdminPortal(page, monitorEmail, acceptancePassword)
      await page.waitForURL('**/admin/monitoring')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        'overview for monitoring-only role',
      )
      await waitVisible(
        page.getByRole('link', { name: messages.monitoringNav, exact: true }),
        'monitoring nav for monitoring-only role',
      )
      await assertCount(
        page.getByRole('link', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        0,
        'roles nav for monitoring-only role',
      )
      await assertCount(
        page.getByRole('link', {
          name: messages.adminNavUsers,
          exact: true,
        }),
        0,
        'users nav for monitoring-only role',
      )
      await assertCount(
        page.getByRole('button', {
          name: messages.adminBackToNotes,
          exact: true,
        }),
        0,
        'notes back link for monitoring-only role',
      )
      const allowed = await fetchOverviewFromPage(page)
      assertEqual(allowed.status, 200, 'monitoring-only overview status')
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      )
      assertEqual(overflow, false, 'horizontal page overflow')
      await scenario.screenshot(
        page,
        `monitoring-${viewport.label}-custom-monitor`,
      )
      await adminSignOut(page)

      await signInAtNotes(page, monitorEmail)
      await waitVisible(
        page.getByRole('heading', {
          name: messages.adminNoAccessHeading,
          exact: true,
        }),
        'no Notes access heading for monitoring-only role',
      )
      await assertText(
        page.getByText(monitorEmail, { exact: true }),
        monitorEmail,
        'monitoring-only email in Notes',
      )
      await assertText(
        page.getByText(messages.notesNoAccessCopy, { exact: true }),
        messages.notesNoAccessCopy,
        'no Notes access copy for monitoring-only role',
      )
      await assertCount(
        page.getByRole('heading', {
          name: messages.notesHeading,
          exact: true,
        }),
        0,
        'note composer heading for monitoring-only role',
      )
      const noAccessSignOut = page.getByRole('button', {
        name: messages.signOut,
        exact: true,
      })
      await assertDesignButton(noAccessSignOut, 'no-access notes sign out')
      await scenario.screenshot(
        page,
        `monitoring-${viewport.label}-notes-no-access`,
      )
      await assertNoAdminNavigation(page)
      await noAccessSignOut.click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.loginHeading,
          exact: true,
        }),
        'login heading after monitoring-only Notes sign-out',
      )

      await signInAtAdminPortal(page, managerEmail, acceptancePassword)
      await page.waitForURL('**/admin/roles')
      await waitVisible(
        page.getByRole('link', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        'roles nav for roles-manage-only role',
      )
      await waitVisible(
        page.getByRole('link', {
          name: messages.adminNavUsers,
          exact: true,
        }),
        'users nav for roles-manage-only role',
      )
      await assertCount(
        page.getByRole('link', { name: messages.monitoringNav, exact: true }),
        0,
        'monitoring nav for roles-manage-only role',
      )
      await assertForbiddenOverview(page)
      await adminSignOut(page)

      await signInAtNotes(page, memberEmail)
      await waitForSignedIn(page, memberEmail)
      await assertNoAdminNavigation(page)
      await assertForbiddenOverview(page)

      await openAdminPortal(page)
      await fillAdminLoginForm(page, memberEmail, acceptancePassword)
      const rejected = await submitAdminLogin(page)
      assertEqual(rejected.status(), 403, 'member admin login status')
      await waitForAlert(
        page,
        messages.adminForbidden,
        'member admin login error',
      )
      await assertNoAdminNavigation(page)
    },
  )
}
