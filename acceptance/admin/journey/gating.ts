import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  waitVisible,
  type Scenario,
} from '../../assertions'
import {
  acceptancePassword,
  baseUrl,
  messages,
  type Viewport,
} from '../../config'
import { registerUserViaApi } from '../../api'
import {
  fillAdminLoginForm,
  fillLoginForm,
  openAdminPortal,
  openApp,
  submitAdminLogin,
  submitLogin,
  waitForAlert,
  waitForSignedIn,
} from '../../ui'
import {
  failAdminSignOutWithLoading,
  failLeaveAdminWithLoading,
  signOutAdminWithLoading,
} from '../shell'

export async function runMemberGatingStep(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const memberEmail = `admin-member-${viewport.label}-${runId}@example.com`

  await scenario.step(
    'keeps admin error states for leave-admin and sign-out',
    async () => {
      await failLeaveAdminWithLoading(page)
      await failAdminSignOutWithLoading(page)
    },
  )

  await scenario.step(
    'hides admin controls from a member and keeps the server authoritative',
    async () => {
      await signOutAdminWithLoading(page)
      await registerUserViaApi(memberEmail)
      await openApp(page)
      await fillLoginForm(page, memberEmail, acceptancePassword)
      await submitLogin(page)
      await waitForSignedIn(page, memberEmail)
      await scenario.screenshot(page, `admin-${viewport.label}-member-hidden`)

      await openAdminPortal(page)
      await fillAdminLoginForm(page, memberEmail, acceptancePassword)
      const rejected = await submitAdminLogin(page)
      assertEqual(rejected.status(), 403, 'member admin login status')
      await waitForAlert(
        page,
        messages.adminForbidden,
        'member admin login error',
      )
      await assertCount(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        0,
        'admin roles heading for forbidden member',
      )
      await scenario.screenshot(
        page,
        `admin-${viewport.label}-member-forbidden`,
      )

      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
      await waitForSignedIn(page, memberEmail)

      const results = await page.evaluate(async () => {
        const roles = await fetch('/api/roles', { credentials: 'same-origin' })
        const permissions = await fetch('/api/permissions', {
          credentials: 'same-origin',
        })
        const create = await fetch('/api/roles', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF': '1',
          },
          body: JSON.stringify({ name: 'Forbidden role', permissions: [] }),
        })
        const users = await fetch('/api/users?email=admin', {
          credentials: 'same-origin',
        })
        const assign = await fetch(
          '/api/users/00000000-0000-0000-0000-000000000000/roles',
          {
            method: 'PUT',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF': '1',
            },
            body: JSON.stringify({ role_ids: [] }),
          },
        )
        const removeUser = await fetch(
          '/api/users/00000000-0000-0000-0000-000000000000',
          {
            method: 'DELETE',
            credentials: 'same-origin',
            headers: { 'X-CSRF': '1' },
          },
        )
        const overview = await fetch('/api/monitoring/overview', {
          credentials: 'same-origin',
        })
        const adminSession = await fetch('/api/admin/session', {
          credentials: 'same-origin',
        })
        const readError = async (response: Response) => {
          const body = (await response.json()) as {
            error?: { code?: string }
          }
          return { status: response.status, code: body.error?.code ?? '' }
        }
        return {
          management: [
            await readError(roles),
            await readError(permissions),
            await readError(create),
            await readError(users),
            await readError(assign),
            await readError(removeUser),
            await readError(overview),
          ],
          adminSession: await readError(adminSession),
        }
      })
      for (const result of results.management) {
        assertEqual(result.status, 403, 'member management endpoint status')
        assertEqual(result.code, 'forbidden', 'member management error code')
      }
      assertEqual(results.adminSession.status, 401, 'member admin session status')
      assertEqual(
        results.adminSession.code,
        'unauthorized',
        'member admin session code',
      )
    },
  )
}
