import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  waitVisible,
} from '../../assertions'
import {
  acceptancePassword,
  baseUrl,
  messages,
  productConfig,
  type Viewport,
} from '../config'
import { registerUserViaApi } from '../../api'
import { runSql } from '../../database'
import {
  assertNoAdminNavigation,
  assertSharedSignedInLayout,
  fillLoginForm,
  openApp,
  productNavLabels,
  signOutFromUserMenu,
  submitLogin,
  waitForSignedIn,
} from '../../ui'
import { signOutNotesWithLoading } from './shell'

export async function runProductEntryStep(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  email: string,
): Promise<void> {
  await scenario.step(
    'shows the shared signed-in layout without admin navigation',
    async () => {
      await assertSharedSignedInLayout(page, viewport, {
        email,
        navLabels: productNavLabels(),
      })
      await assertNoAdminNavigation(page)
    },
  )
}

export async function runNoAccessJourney(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const email = `no-access-${viewport.label}-${runId}@example.com`
  const roleName = `No Notes access ${viewport.label} ${runId}`

  await scenario.step('signs out before the no-access check', async () => {
    await signOutNotesWithLoading(page)
  })

  await scenario.step(
    'shows the no-access panel to a User without the product permission',
    async () => {
      const userId = await registerUserViaApi(email)
      await runSql(`delete from user_roles where user_id = '${userId}'`)
      await runSql(
        `with created as (
          insert into roles (name) values ('${roleName}')
          returning id
        )
        insert into user_roles (user_id, role_id)
        select '${userId}', id from created`,
      )
      await runSql(
        `insert into role_permissions (role_id, permission_code)
        select id, 'monitoring:read' from roles where name = '${roleName}'`,
      )

      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
      await openApp(page)
      await fillLoginForm(page, email, acceptancePassword)
      await submitLogin(page)
      await waitForSignedIn(page, email)
      await page.waitForURL(
        (url) => url.pathname === productConfig.homePath,
      )
      assertPath(page, productConfig.homePath, 'no-access product path')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.adminNoAccessHeading,
          exact: true,
        }),
        'no-access heading',
      )
      await waitVisible(
        page.getByText(messages.notesNoAccessCopy, { exact: true }),
        'no-access copy',
      )
      await assertCount(
        page.getByRole('heading', {
          name: messages.notesHeading,
          exact: true,
        }),
        0,
        'composer heading for no-access User',
      )
      await assertSharedSignedInLayout(page, viewport, {
        email,
        navLabels: productNavLabels(),
      })
      await scenario.screenshot(
        page,
        `main-${viewport.label}-no-access`,
      )
      await assertNoAdminNavigation(page)
      const response = await signOutFromUserMenu(page)
      assertEqual(response.status(), 204, 'no-access sign out status')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.loginHeading,
          exact: true,
        }),
        'login heading after no-access sign out',
      )
    },
  )
}
