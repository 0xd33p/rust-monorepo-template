import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  assertText,
  waitVisible,
  type Scenario,
} from '../../assertions'
import { registerUserViaApi } from '../../api'
import { baseUrl, messages, type Viewport } from '../../config'
import { runSql } from '../../database'
import { productConfig } from '../../product/config'
import {
  assertShadcnButton,
  assertShadcnField,
  assertSharedSignedInLayout,
  assertSignedInEmail,
  fillAdminLoginForm,
  openAdminPortal,
  openSidebar,
  productNavLabels,
  productNavigation,
  submitAdminLogin,
  waitForAdminArea,
} from '../../ui'
import { oldPassword } from './context'

export async function assertSignedOutRedirect(
  scenario: Scenario,
  page: Page,
): Promise<void> {
  await scenario.step(
    'redirects a signed-out visit to change password to sign-in',
    async () => {
      await page.goto(`${baseUrl}/change-password`, {
        waitUntil: 'domcontentloaded',
      })
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading for signed-out change password',
      )
      assertPath(page, '/login', 'signed-out change password path')
      await assertCount(
        page.getByRole('heading', { name: messages.changeHeading, exact: true }),
        0,
        'change password heading for signed-out visitor',
      )
    },
  )
}

export async function openChangeScreenAgain(page: Page): Promise<void> {
  await page.goto(`${baseUrl}/change-password`, {
    waitUntil: 'domcontentloaded',
  })
  await waitVisible(
    page.getByRole('heading', { name: messages.changeHeading, exact: true }),
    'change password heading after reload',
  )
  await waitVisible(
    page.getByLabel(messages.changeCurrentLabel, { exact: true }),
    'change current password input after reload',
  )
}

export async function openChangeScreenFromNotes(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  email: string,
): Promise<void> {
  await scenario.step(
    'signs in as an admin-scoped user and opens change password from Notes',
    async () => {
      const userId = await registerUserViaApi(email)
      await runSql(
        `insert into user_roles (user_id, role_id)
         select '${userId}', id from roles where key = 'admin'
         on conflict (user_id, role_id) do nothing`,
      )
      await openAdminPortal(page)
      await fillAdminLoginForm(page, email, oldPassword)
      const login = await submitAdminLogin(page)
      assertEqual(login.status(), 200, 'change password admin login status')
      await waitForAdminArea(page)

      await page.goto(`${baseUrl}${productConfig.homePath}`, {
        waitUntil: 'domcontentloaded',
      })
      await page.waitForURL((url) => url.pathname === productConfig.homePath)
      assertPath(page, productConfig.homePath, 'change password notes home')
      await assertSignedInEmail(
        page,
        email,
        'change password signed-in email',
      )
      await openSidebar(page)
      const link = productNavigation(page).getByRole('link', {
        name: messages.changeLink,
        exact: true,
      })
      await waitVisible(link, 'Notes change password link')
      assertEqual(
        await link.getAttribute('href'),
        '/change-password',
        'Notes change password link href',
      )
      await link.click()
      await waitVisible(
        page.getByRole('heading', { name: messages.changeHeading, exact: true }),
        'change password heading',
      )
      assertPath(page, '/change-password', 'change password path')
      await assertText(
        page.getByText(messages.changeDescription, { exact: true }),
        messages.changeDescription,
        'change password description',
      )
      await assertSharedSignedInLayout(page, viewport, {
        email,
        navLabels: productNavLabels(),
      })

      const currentInput = page.getByLabel(messages.changeCurrentLabel, {
        exact: true,
      })
      const newInput = page.getByLabel(messages.changeNewLabel, {
        exact: true,
      })
      const confirmInput = page.getByLabel(messages.changeConfirmLabel, {
        exact: true,
      })
      await waitVisible(currentInput, 'change current password input')
      await waitVisible(newInput, 'change new password input')
      await waitVisible(confirmInput, 'change confirm password input')
      for (const [input, labelText, label] of [
        [currentInput, messages.changeCurrentLabel, 'change current password'],
        [newInput, messages.changeNewLabel, 'change new password'],
        [confirmInput, messages.changeConfirmLabel, 'change confirm password'],
      ] as const) {
        await assertShadcnField(
          input,
          page.getByText(labelText, { exact: true }),
          label,
          viewport.label,
        )
        assertEqual(
          await input.getAttribute('aria-required'),
          'true',
          `${label} aria-required`,
        )
      }
      assertEqual(
        await currentInput.getAttribute('autocomplete'),
        'current-password',
        'change current password autocomplete',
      )
      assertEqual(
        await newInput.getAttribute('aria-describedby'),
        'password-requirements',
        'change new password describedby',
      )
      assertEqual(
        await confirmInput.getAttribute('autocomplete'),
        'new-password',
        'change confirm password autocomplete',
      )
      await waitVisible(
        page.getByText(messages.resetRequirement, { exact: true }),
        'change password requirement',
      )
      const submit = page.getByRole('button', {
        name: messages.changeSubmit,
        exact: true,
      })
      await assertShadcnButton(submit, 'change submit')
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-password`,
      )
    },
  )
}
