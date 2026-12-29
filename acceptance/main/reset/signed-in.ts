import { assertEqual, assertPath, assertText, waitVisible } from '../../assertions'
import { registerUserViaApi, requestPasswordResetViaApi } from '../../api'
import { baseUrl, messages } from '../../config'
import { runSql } from '../../database'
import { resetLinkFromMessage, waitForMessageForRecipient } from '../../mailpit'
import { waitForAlert } from '../../ui'
import type { ResetContext } from './context'
import { fillResetPasswordForm, waitForResetResponse } from './form'

export async function runSignedInSteps({
  scenario,
  page,
  viewport,
  email,
  runId,
  resetLink,
}: ResetContext): Promise<void> {
  await scenario.step(
    'completes reset while signed in without refreshing the current session',
    async () => {
      const secondEmail = `reset-signed-in-${viewport.label}-${runId}@example.com`
      await registerUserViaApi(secondEmail)
      await requestPasswordResetViaApi(secondEmail)
      const secondMessage = await waitForMessageForRecipient(
        secondEmail,
        (summary) => summary.Subject === messages.passwordResetEmailSubject,
      )
      const secondLink = resetLinkFromMessage(secondMessage)
      const secondPassword = 'signed in reset password 2026'

      const sessionBefore = (await page.context().cookies()).find(
        (cookie) => cookie.name === 'session',
      )?.value
      await page.goto(secondLink, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', { name: messages.resetHeading, exact: true }),
        'reset heading while signed in',
      )
      assertPath(page, '/reset-password', 'signed-in reset path')
      await fillResetPasswordForm(page, secondPassword)
      const responsePromise = waitForResetResponse(page)
      await page
        .getByRole('button', { name: messages.resetSubmit, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 204, 'signed-in reset response status')
      assertEqual(
        (response.headers()['set-cookie'] ?? '').includes('session='),
        false,
        'signed-in reset sets no session cookie',
      )
      await waitVisible(
        page.getByRole('heading', { name: messages.loginHeading, exact: true }),
        'login heading after signed-in reset',
      )
      assertPath(page, '/login', 'login path after signed-in reset')
      await assertText(
        page.getByText(messages.resetSuccess, { exact: true }),
        messages.resetSuccess,
        'signed-in reset success notice',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-reset-signed-in-success`,
      )
      const sessionAfter = (await page.context().cookies()).find(
        (cookie) => cookie.name === 'session',
      )?.value
      assertEqual(
        sessionAfter,
        sessionBefore,
        'signed-in reset keeps the existing session cookie',
      )
      const current = await page.evaluate(async () => {
        const me = await fetch('/api/auth/me', { credentials: 'same-origin' })
        const body = me.ok ? ((await me.json()) as { email?: string }) : null
        return { status: me.status, email: body?.email }
      })
      assertEqual(current.status, 200, 'signed-in reset keeps the session')
      assertEqual(
        current.email,
        email,
        'signed-in reset caller keeps the same User session',
      )
    },
  )

  await scenario.step(
    'shows the invalid token state for a used link with a request-new link',
    async () => {
      await page.goto(resetLink, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', { name: messages.resetHeading, exact: true }),
        'reset heading for used link',
      )
      await fillResetPasswordForm(page, 'reused link password 2026')
      const responsePromise = waitForResetResponse(page)
      await page
        .getByRole('button', { name: messages.resetSubmit, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 400, 'used reset token status')
      const body = (await response.json()) as {
        error?: { code?: string; field?: string }
      }
      assertEqual(
        body.error?.code,
        'invalid_reset_token',
        'used reset token error code',
      )
      assertEqual(body.error?.field, 'token', 'used reset token error field')
      await waitForAlert(
        page,
        messages.resetInvalidToken,
        'used reset token error',
      )
      const requestNew = page.getByRole('link', {
        name: messages.resetRequestNew,
        exact: true,
      })
      await waitVisible(requestNew, 'used reset token request new link')
      assertEqual(
        await requestNew.getAttribute('href'),
        '/forgot-password',
        'request new email link target',
      )
      await waitVisible(
        page.getByRole('link', { name: messages.resetBack, exact: true }),
        'used reset token back to sign-in link',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-reset-invalid-token`,
      )
    },
  )

  await scenario.step(
    'shows the invalid token state for an expired link',
    async () => {
      const expiredEmail = `reset-expired-${viewport.label}-${runId}@example.com`
      await registerUserViaApi(expiredEmail)
      await requestPasswordResetViaApi(expiredEmail)
      const expiredMessage = await waitForMessageForRecipient(
        expiredEmail,
        (summary) => summary.Subject === messages.passwordResetEmailSubject,
      )
      const expiredLink = resetLinkFromMessage(expiredMessage)
      await runSql(
        `update password_reset_tokens set created_at = now() - interval '2 minutes', expires_at = now() - interval '1 minute' where user_id = (select id from users where email = '${expiredEmail}')`,
      )
      await page.goto(`${baseUrl}/login`, { waitUntil: 'domcontentloaded' })

      await page.goto(expiredLink, { waitUntil: 'domcontentloaded' })
      await waitVisible(
        page.getByRole('heading', { name: messages.resetHeading, exact: true }),
        'reset heading for expired link',
      )
      await fillResetPasswordForm(page, 'expired link password 2026')
      const responsePromise = waitForResetResponse(page)
      await page
        .getByRole('button', { name: messages.resetSubmit, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 400, 'expired reset token status')
      const body = (await response.json()) as {
        error?: { code?: string; field?: string }
      }
      assertEqual(
        body.error?.code,
        'invalid_reset_token',
        'expired reset token error code',
      )
      assertEqual(body.error?.field, 'token', 'expired reset token error field')
      await waitForAlert(
        page,
        messages.resetInvalidToken,
        'expired reset token error',
      )
      await waitVisible(
        page.getByRole('link', {
          name: messages.resetRequestNew,
          exact: true,
        }),
        'expired reset token request new link',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-reset-expired-token`,
      )
    },
  )
}
