import {
  assertEqual,
  assertInputValue,
  assertPath,
  waitVisible,
} from '../../assertions'
import { messages } from '../../config'
import { waitForAlert } from '../../ui'
import {
  anotherPassword,
  newPassword,
  type ChangeContext,
} from './context'
import { fillChangePasswordForm, waitForChangeResponse } from './fill'
import { openChangeScreenAgain } from './success'

export async function runLockoutStep({
  scenario,
  page,
  viewport,
}: ChangeContext): Promise<void> {
  await scenario.step(
    'locks repeated wrong current-password attempts and maps rate_limited',
    async () => {
      await openChangeScreenAgain(page)
      const attempts = await page.evaluate(async (candidate) => {
        const results: { status: number; code: string }[] = []
        for (let index = 0; index < 5; index += 1) {
          const response = await fetch('/api/auth/password/change', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF': '1',
            },
            body: JSON.stringify({
              current_password: 'wrong lockout current 2026',
              new_password: candidate,
            }),
          })
          let code = ''
          try {
            const body = (await response.json()) as {
              error?: { code?: string }
            }
            code = body.error?.code ?? ''
          } catch {
            code = ''
          }
          results.push({ status: response.status, code })
        }
        return results
      }, anotherPassword)
      assertEqual(attempts.length, 5, 'lockout attempt count')
      for (const [index, attempt] of attempts.entries()) {
        assertEqual(attempt.status, 400, `lockout attempt ${index + 1} status`)
        assertEqual(
          attempt.code,
          'invalid_current_password',
          `lockout attempt ${index + 1} code`,
        )
      }

      await fillChangePasswordForm(page, newPassword, anotherPassword)
      const responsePromise = waitForChangeResponse(page)
      await page
        .getByRole('button', { name: messages.changeSubmit, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 429, 'locked change password status')
      const body = (await response.json()) as {
        error?: { code?: string }
      }
      assertEqual(body.error?.code, 'rate_limited', 'locked change error code')
      await waitForAlert(
        page,
        messages.rateLimited,
        'change rate limited alert',
      )
      await waitVisible(
        page.getByRole('button', { name: messages.changeSubmit, exact: true }),
        'change submit enabled after rate limit',
      )
      assertPath(page, '/change-password', 'locked change path')
      await assertInputValue(
        page.getByLabel(messages.changeCurrentLabel, { exact: true }),
        newPassword,
        'locked change current password preserved',
      )
      await assertInputValue(
        page.getByLabel(messages.changeNewLabel, { exact: true }),
        anotherPassword,
        'locked change new password preserved',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-locked`,
      )
    },
  )
}
