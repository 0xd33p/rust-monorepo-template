import {
  assertEqual,
  assertInputValue,
  waitVisible,
} from '../../assertions'
import { messages } from '../../config'
import { waitForAlert } from '../../ui'
import {
  fillChangePasswordForm,
  waitForChangeResponse,
} from './fill'
import {
  newPassword,
  oldPassword,
  wrongCurrentPassword,
  type ChangeContext,
} from './context'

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
