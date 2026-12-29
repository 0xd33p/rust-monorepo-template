import {
  assertEqual,
  assertInputValue,
  waitVisible,
} from '../../assertions'
import { messages } from '../../config'
import { waitForAlert } from '../../ui'
import type { ChangeContext } from './context'
import { fillChangePasswordForm, waitForChangeResponse } from './fill'
import { newPassword, wrongCurrentPassword } from './context'

export async function runWrongCurrentStep({
  scenario,
  page,
  viewport,
}: ChangeContext): Promise<void> {
  await scenario.step(
    'rejects a wrong current password and preserves input',
    async () => {
      await fillChangePasswordForm(page, wrongCurrentPassword, newPassword)
      const responsePromise = waitForChangeResponse(page)
      await page
        .getByRole('button', { name: messages.changeSubmit, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 400, 'wrong current password status')
      const body = (await response.json()) as {
        error?: { code?: string; field?: string }
      }
      assertEqual(
        body.error?.code,
        'invalid_current_password',
        'wrong current password error code',
      )
      assertEqual(
        body.error?.field,
        'current_password',
        'wrong current password error field',
      )
      await waitForAlert(
        page,
        messages.invalidCurrentPassword,
        'wrong current password error',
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
        wrongCurrentPassword,
        'wrong current password preserved',
      )
      await assertInputValue(
        newInput,
        newPassword,
        'new password preserved after wrong current',
      )
      await assertInputValue(
        confirmInput,
        newPassword,
        'confirmation preserved after wrong current',
      )
      assertEqual(
        await currentInput.getAttribute('aria-invalid'),
        'true',
        'wrong current password aria-invalid',
      )
      assertEqual(
        await currentInput.getAttribute('aria-describedby'),
        'current-password-error',
        'wrong current password describedby',
      )
      await waitVisible(
        page.getByRole('button', { name: messages.changeSubmit, exact: true }),
        'change submit after wrong current password',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-wrong-current`,
      )
    },
  )
}
