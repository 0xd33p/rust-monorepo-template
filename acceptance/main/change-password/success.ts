import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  assertCount,
  assertEqual,
  assertFontSize,
  assertPath,
  assertText,
  waitVisible,
} from '../../assertions'
import { baseUrl, logsDir, messages } from '../../config'
import { sleep } from '../../process'
import { productConfig } from '../../product/config'
import { assertLoadingButton } from '../../ui'
import {
  newPassword,
  oldPassword,
  type ChangeContext,
} from './context'
import { fillChangePasswordForm, waitForChangeResponse } from './fill'

export async function runChangeSuccessStep({
  scenario,
  page,
  viewport,
  email,
}: ChangeContext): Promise<void> {
  await scenario.step(
    'changes the password with loading state and shows the success notice',
    async () => {
      await fillChangePasswordForm(page, oldPassword, newPassword)
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/api/auth/password/change', async (route) => {
        if (
          route.request().method() === 'POST' &&
          new URL(route.request().url()).pathname ===
            '/api/auth/password/change'
        ) {
          await gate
        }
        await route.continue()
      })
      try {
        const responsePromise = waitForChangeResponse(page)
        await page
          .getByRole('button', { name: messages.changeSubmit, exact: true })
          .click()
        const loadingButton = page.getByRole('button', {
          name: messages.changeLoading,
          exact: true,
        })
        await assertLoadingButton(loadingButton, 'change submit loading button')
        await assertFontSize(
          loadingButton,
          '17px',
          'change loading design-system size',
        )
        release()
        const response = await responsePromise
        assertEqual(response.status(), 204, 'change password response status')
      } finally {
        release()
        await page.unroute('**/api/auth/password/change')
      }

      await waitVisible(
        page
          .getByRole('status')
          .filter({ hasText: messages.changeSuccess }),
        'change password success notice',
      )
      await assertText(
        page.getByText(messages.changeSuccess, { exact: true }),
        messages.changeSuccess,
        'change password success copy',
      )
      assertPath(page, '/change-password', 'path after change success')
      await assertCount(
        page.getByRole('button', { name: messages.changeSubmit, exact: true }),
        0,
        'change submit button after success',
      )
      const homeLink = page.getByRole('link', {
        name: `Về ${productConfig.name}`,
        exact: true,
      })
      await waitVisible(homeLink, 'change password home link')
      assertEqual(
        await homeLink.getAttribute('href'),
        productConfig.homePath,
        'change password home link href',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-success`,
      )
    },
  )

  await scenario.step(
    'keeps the current admin-scoped session and records secret-free telemetry',
    async () => {
      const state = await page.evaluate(async () => {
        const me = await fetch('/api/auth/me', { credentials: 'same-origin' })
        const meBody = me.ok
          ? ((await me.json()) as { email?: string })
          : null
        const admin = await fetch('/api/admin/session', {
          credentials: 'same-origin',
        })
        const roles = await fetch('/api/roles', {
          credentials: 'same-origin',
        })
        const overview = await fetch('/api/monitoring/overview', {
          credentials: 'same-origin',
        })
        return {
          meStatus: me.status,
          email: meBody?.email,
          adminStatus: admin.status,
          rolesStatus: roles.status,
          overviewStatus: overview.status,
          overviewText: await overview.text(),
        }
      })
      assertEqual(state.meStatus, 200, 'current session after change')
      assertEqual(
        state.email,
        email,
        'current session email after change',
      )
      assertEqual(state.adminStatus, 200, 'current admin scope after change')
      assertEqual(state.rolesStatus, 200, 'admin endpoint after change')
      assertEqual(state.overviewStatus, 200, 'overview after change')
      assertEqual(
        state.overviewText.includes('"auth_password_change"'),
        true,
        'overview includes auth_password_change operation',
      )
      const cookie = (await page.context().cookies()).find(
        (entry) => entry.name === 'session',
      )?.value
      const secrets = [
        email,
        oldPassword,
        newPassword,
        'wrong current password 2026',
        ...(cookie ? [cookie] : []),
      ]
      for (const secret of secrets) {
        assertEqual(
          state.overviewText.includes(secret),
          false,
          `overview leaks ${secret}`,
        )
      }

      const logPath = join(logsDir, 'backend.log')
      let logs = ''
      const deadline = Date.now() + 3000
      while (Date.now() < deadline) {
        logs = await readFile(logPath, 'utf8')
        if (logs.includes('/api/auth/password/change')) {
          break
        }
        await sleep(50)
      }
      assertEqual(
        logs.includes('/api/auth/password/change'),
        true,
        'backend log records change password path',
      )
      for (const secret of secrets) {
        assertEqual(
          logs.includes(secret),
          false,
          `backend log leaks ${secret}`,
        )
      }
    },
  )
}

export async function openChangeScreenAgain(page: ChangeContext['page']) {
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
