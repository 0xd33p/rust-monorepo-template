import {
  assertCount,
  assertEqual,
  assertInputValue,
  assertPath,
  waitVisible,
} from '../../assertions'
import { baseUrl, messages } from '../../config'
import {
  assertCenteredAuthCard,
  assertShadcnButton,
  assertShadcnField,
  waitForAlert,
} from '../../ui'
import type { ResetContext } from './context'

export async function runErrorSteps({
  scenario,
  page,
  viewport,
  resetLink,
  resetRequests,
}: ResetContext): Promise<void> {
  await scenario.step(
    'opens the emailed reset link with requirements and confirmation',
    async () => {
      await page.goto(resetLink, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', { name: messages.resetHeading, exact: true }),
        'reset password heading',
      )
      assertPath(page, '/reset-password', 'reset password path')
      await assertCenteredAuthCard(page, `reset-${viewport.label}`)
      await waitVisible(
        page.getByText(messages.resetRequirement, { exact: true }),
        'reset password requirement',
      )
      const newPasswordInput = page.getByLabel(messages.resetNewPasswordLabel, {
        exact: true,
      })
      const confirmInput = page.getByLabel(messages.resetConfirmLabel, {
        exact: true,
      })
      await assertShadcnField(
        newPasswordInput,
        page.getByText(messages.resetNewPasswordLabel, { exact: true }),
        'reset new password',
        viewport.label,
      )
      await waitVisible(confirmInput, 'reset confirmation field')
      assertEqual(
        await newPasswordInput.getAttribute('aria-describedby'),
        'password-requirements',
        'reset new password describedby',
      )
      const submit = page.getByRole('button', {
        name: messages.resetSubmit,
        exact: true,
      })
      await assertShadcnButton(submit, 'reset submit button')
      await scenario.screenshot(page, `auth-${viewport.label}-reset-password`)
    },
  )

  await scenario.step(
    'shows Vietnamese missing and malformed token states without a request',
    async () => {
      const requestsBefore = resetRequests.length
      for (const [suffix, label] of [
        ['', 'missing'],
        ['#token=short', 'malformed'],
      ] as const) {
        await page.goto(`${baseUrl}/reset-password${suffix}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitVisible(
          page.getByRole('heading', {
            name: messages.resetHeading,
            exact: true,
          }),
          `reset heading for ${label} token`,
        )
        await waitForAlert(
          page,
          messages.resetInvalidToken,
          `reset ${label} token error`,
        )
        await waitVisible(
          page.getByRole('link', {
            name: messages.resetRequestNew,
            exact: true,
          }),
          `reset ${label} request new email link`,
        )
        await assertCount(
          page.getByRole('button', { name: messages.resetSubmit, exact: true }),
          0,
          `reset submit absent for ${label} token`,
        )
        if (label === 'missing') {
          await scenario.screenshot(
            page,
            `auth-${viewport.label}-reset-missing-token`,
          )
        }
      }
      await page.waitForTimeout(150)
      assertEqual(
        resetRequests.length,
        requestsBefore,
        'no reset request sent for missing or malformed token',
      )
      await page
        .getByRole('link', { name: messages.resetRequestNew, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', { name: messages.forgotHeading, exact: true }),
        'forgot heading from reset token error link',
      )
      assertPath(page, '/forgot-password', 'forgot path from reset token error')
    },
  )

  await scenario.step(
    'rejects mismatched confirmation in the browser and preserves input',
    async () => {
      await page.goto(resetLink, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', { name: messages.resetHeading, exact: true }),
        'reset heading for mismatch test',
      )
      const requestsBefore = resetRequests.length
      const newPassword = 'new acceptance password 2026'
      const mismatch = 'different confirmation 2026'
      const newInput = page.getByLabel(messages.resetNewPasswordLabel, {
        exact: true,
      })
      const confirmInput = page.getByLabel(messages.resetConfirmLabel, {
        exact: true,
      })
      await newInput.fill(newPassword)
      await confirmInput.fill(mismatch)
      await page
        .getByRole('button', { name: messages.resetSubmit, exact: true })
        .click()
      await waitForAlert(
        page,
        messages.setupConfirmMismatch,
        'reset confirmation mismatch error',
      )
      await assertInputValue(
        newInput,
        newPassword,
        'reset new password preserved on mismatch',
      )
      await assertInputValue(
        confirmInput,
        mismatch,
        'reset confirmation preserved on mismatch',
      )
      assertEqual(
        await confirmInput.getAttribute('aria-invalid'),
        'true',
        'reset confirmation aria-invalid',
      )
      assertEqual(
        await confirmInput.getAttribute('aria-describedby'),
        'confirm-password-error',
        'reset confirmation describedby',
      )
      await page.waitForTimeout(150)
      assertEqual(
        resetRequests.length,
        requestsBefore,
        'no reset request sent for mismatched confirmation',
      )
      await scenario.screenshot(page, `auth-${viewport.label}-reset-mismatch`)
    },
  )

  await scenario.step(
    'rejects weak and common passwords without consuming the link',
    async () => {
      const newInput = page.getByLabel(messages.resetNewPasswordLabel, {
        exact: true,
      })
      const confirmInput = page.getByLabel(messages.resetConfirmLabel, {
        exact: true,
      })
      for (const [weak, label] of [
        ['short', 'weak'],
        ['passwordpassword', 'common'],
      ] as const) {
        await newInput.fill(weak)
        await confirmInput.fill(weak)
        const responsePromise = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/auth/password/reset',
        )
        await page
          .getByRole('button', { name: messages.resetSubmit, exact: true })
          .click()
        const response = await responsePromise
        assertEqual(response.status(), 422, `reset ${label} password status`)
        const body = (await response.json()) as {
          error?: { code?: string; field?: string }
        }
        assertEqual(
          body.error?.code,
          'validation_error',
          `reset ${label} password error code`,
        )
        assertEqual(
          body.error?.field,
          'new_password',
          `reset ${label} password error field`,
        )
        await waitForAlert(
          page,
          messages.invalidPassword,
          `reset ${label} password error`,
        )
        await assertInputValue(
          newInput,
          weak,
          `reset ${label} new password preserved`,
        )
        await assertInputValue(
          confirmInput,
          weak,
          `reset ${label} confirmation preserved`,
        )
      }
      await scenario.screenshot(page, `auth-${viewport.label}-reset-validation`)
    },
  )
}
