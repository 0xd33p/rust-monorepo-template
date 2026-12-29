import {
  assertEqual,
  assertInputValue,
} from '../../assertions'
import { messages } from '../../config'
import { waitForAlert } from '../../ui'
import type { ChangeContext } from './context'
import { fillChangePasswordForm } from './fill'
import { oldPassword } from './context'

export async function runMismatchStep({
  scenario,
  page,
  viewport,
  requests,
}: ChangeContext): Promise<void> {
  await scenario.step(
    'rejects mismatched confirmation in the browser and preserves input',
    async () => {
      const requestsBefore = requests.length
      const mismatched = 'mismatched new password 2026'
      const differentConfirmation = 'different confirmation 2026'
      await fillChangePasswordForm(
        page,
        oldPassword,
        mismatched,
        differentConfirmation,
      )
      await page
        .getByRole('button', { name: messages.changeSubmit, exact: true })
        .click()
      await waitForAlert(
        page,
        messages.setupConfirmMismatch,
        'change confirmation mismatch error',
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
        'change current password preserved on mismatch',
      )
      await assertInputValue(
        newInput,
        mismatched,
        'change new password preserved on mismatch',
      )
      await assertInputValue(
        confirmInput,
        differentConfirmation,
        'change confirmation preserved on mismatch',
      )
      assertEqual(
        await confirmInput.getAttribute('aria-invalid'),
        'true',
        'change confirmation aria-invalid',
      )
      assertEqual(
        await confirmInput.getAttribute('aria-describedby'),
        'confirm-password-error',
        'change confirmation describedby',
      )
      await page.waitForTimeout(150)
      assertEqual(
        requests.length,
        requestsBefore,
        'no change request sent for mismatched confirmation',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-change-mismatch`,
      )
    },
  )
}
