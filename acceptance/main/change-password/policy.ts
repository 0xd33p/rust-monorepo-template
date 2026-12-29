import { assertEqual, assertInputValue } from '../../assertions'
import { messages } from '../../config'
import { waitForAlert } from '../../ui'
import type { ChangeContext } from './context'
import { fillChangePasswordForm, waitForChangeResponse } from './fill'
import { oldPassword } from './context'

export async function runPolicyValidationStep({
  scenario,
  page,
  viewport,
  requests,
}: ChangeContext): Promise<void> {
  await scenario.step(
    'rejects weak and common new passwords and preserves input',
    async () => {
      for (const weak of ['short', 'passwordpassword']) {
        await fillChangePasswordForm(page, oldPassword, weak)
        const responsePromise = waitForChangeResponse(page)
        await page
          .getByRole('button', { name: messages.changeSubmit, exact: true })
          .click()
        const response = await responsePromise
        assertEqual(response.status(), 422, `change ${weak} password status`)
        const body = (await response.json()) as {
          error?: { code?: string; field?: string }
        }
        assertEqual(
          body.error?.code,
          'validation_error',
          `change ${weak} password error code`,
        )
        assertEqual(
          body.error?.field,
          'new_password',
          `change ${weak} password error field`,
        )
        await waitForAlert(
          page,
          messages.invalidPassword,
          `change ${weak} password error`,
        )
        const currentInput = page.getByLabel(messages.changeCurrentLabel, {
          exact: true,
        })
        const newInput = page.getByLabel(messages.changeNewLabel, {
          exact: true,
        })
        const confirmInput = page.getByLabel(messages.changeConfirmLabel, {
          exact: true,
        })
        await assertInputValue(
          currentInput,
          oldPassword,
          `change ${weak} current password preserved`,
        )
        await assertInputValue(
          newInput,
          weak,
          `change ${weak} new password preserved`,
        )
        await assertInputValue(
          confirmInput,
          weak,
          `change ${weak} confirmation preserved`,
        )
        assertEqual(
          await newInput.getAttribute('aria-invalid'),
          'true',
          `change ${weak} new password aria-invalid`,
        )
        assertEqual(
          await newInput.getAttribute('aria-describedby'),
          'password-requirements new-password-error',
          `change ${weak} new password describedby`,
        )
      }
      await page.waitForTimeout(150)
      assertEqual(
        requests.length,
        2,
        'only the two policy change requests were sent',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-validation`,
      )
    },
  )
}
