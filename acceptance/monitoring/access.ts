import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  waitVisible,
  type Scenario,
} from '../assertions'
import { acceptancePassword, messages, type Viewport } from '../config'
import {
  fillLoginForm,
  openApp,
  signOut,
  submitLogin,
  switchToLogin,
} from '../ui'
import { signInAs } from '../admin/journey/session'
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

async function signInWithoutNotes(page: Page, email: string): Promise<void> {
  await openApp(page)
  await switchToLogin(page)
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
    'enforces the monitoring permission matrix and nav visibility',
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

      await signOut(page)
      await signInWithoutNotes(page, monitorEmail)
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        'overview for monitoring-only role',
      )
      await assertCount(
        page.getByRole('button', { name: messages.adminNav, exact: true }),
        0,
        'admin nav for monitoring-only role',
      )
      await assertCount(
        page.getByRole('button', { name: 'Ghi chú', exact: true }),
        0,
        'notes nav for monitoring-only role',
      )
      await waitVisible(
        page.getByRole('button', { name: messages.monitoringNav, exact: true }),
        'monitoring nav for monitoring-only role',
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
      await signOut(page)

      await signInWithoutNotes(page, managerEmail)
      await waitVisible(
        page.getByRole('button', { name: messages.adminNav, exact: true }),
        'admin nav for roles-manage-only role',
      )
      await assertCount(
        page.getByRole('button', { name: messages.monitoringNav, exact: true }),
        0,
        'monitoring nav for roles-manage-only role',
      )
      await assertForbiddenOverview(page)
      await signOut(page)

      await signInAs(page, memberEmail)
      await assertCount(
        page.getByRole('button', { name: messages.adminNav, exact: true }),
        0,
        'admin nav for plain member',
      )
      await assertCount(
        page.getByRole('button', { name: messages.monitoringNav, exact: true }),
        0,
        'monitoring nav for plain member',
      )
      await assertForbiddenOverview(page)
    },
  )
}
