import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertFontSize,
  assertFontWeight,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../../assertions'
import {
  acceptancePassword,
  messages,
  type Viewport,
} from '../../../config'
import {
  fillAdminLoginForm,
  fillLoginForm,
  openAdminPortal,
  openApp,
  submitAdminLogin,
  submitLogin,
  waitForAdminArea,
  waitForAlert,
  waitForSignedIn,
} from '../../../ui'

export async function signInAs(page: Page, email: string): Promise<void> {
  await openApp(page)
  await fillLoginForm(page, email, acceptancePassword)
  await submitLogin(page)
  await waitForSignedIn(page, email)
}

export async function signInAsAdmin(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
): Promise<void> {
  await scenario.step(
    'signs in to Notes without exposing an admin entry',
    async () => {
      await signInAs(page, adminEmail)
      await assertCount(
        page.getByRole('link', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        0,
        'roles link in Notes',
      )
      await assertCount(
        page.getByRole('link', {
          name: messages.adminNavUsers,
          exact: true,
        }),
        0,
        'users link in Notes',
      )
      await assertCount(
        page.getByRole('link', {
          name: messages.monitoringNav,
          exact: true,
        }),
        0,
        'monitoring link in Notes',
      )
      await assertCount(
        page.getByRole('button', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        0,
        'admin button in Notes',
      )
      const statuses = await page.evaluate(async () => {
        const roles = await fetch('/api/roles', { credentials: 'same-origin' })
        const overview = await fetch('/api/monitoring/overview', {
          credentials: 'same-origin',
        })
        const session = await fetch('/api/admin/session', {
          credentials: 'same-origin',
        })
        return [roles.status, overview.status, session.status]
      })
      assertEqual(statuses[0], 401, 'roles request from Notes session')
      assertEqual(statuses[1], 401, 'overview request from Notes session')
      assertEqual(statuses[2], 401, 'admin session request from Notes session')
    },
  )

  await scenario.step(
    'requires a fresh admin login at /admin',
    async () => {
      await openAdminPortal(page)
      const backLink = page.getByRole('link', {
        name: messages.adminBackToNotes,
        exact: true,
      })
      await waitVisible(backLink, 'admin login home link')
      assertEqual(
        await backLink.getAttribute('href'),
        '/notes',
        'admin login home link href',
      )
      const loginButton = page.getByRole('button', {
        name: messages.adminLoginSubmit,
        exact: true,
      })
      await assertFontWeight(
        loginButton,
        '700',
        'admin login button design-system weight',
      )
      await assertFontSize(
        page.getByLabel('Email', { exact: true }),
        '15px',
        'admin login input design-system size',
      )
      await assertText(
        page.getByText(messages.adminLoginDescription, { exact: true }),
        messages.adminLoginDescription,
        'admin login description',
      )
      await assertCount(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        0,
        'admin roles heading before login',
      )
      await scenario.screenshot(page, `admin-${viewport.label}-login`)

      await fillAdminLoginForm(page, adminEmail, 'wrong password 123456')
      const wrong = await submitAdminLogin(page)
      assertEqual(wrong.status(), 401, 'admin login wrong password status')
      await waitForAlert(
        page,
        messages.invalidCredentials,
        'admin login error',
      )
      await assertPath(page, '/admin', 'admin login stays at /admin')

      await fillAdminLoginForm(page, adminEmail, acceptancePassword)
      const login = await submitAdminLogin(page)
      assertEqual(login.status(), 200, 'admin login status')
      await waitForAdminArea(page)
      await page.waitForURL('**/admin/roles')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        'admin roles heading after login',
      )
      await assertPath(page, '/admin/roles', 'admin landing path')
    },
  )
}
