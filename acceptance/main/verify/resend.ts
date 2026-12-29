import {
  assertCount,
  assertEqual,
  assertPath,
  assertText,
  waitDetached,
  waitVisible,
} from '../../assertions'
import { runSql } from '../../database'
import {
  verificationLinkFromMessage,
  verificationTokenFromMessage,
  waitForLatestMessageForRecipient,
  waitForNewMessageForRecipient,
} from '../../mailpit'
import {
  acceptancePassword,
  baseUrl,
  messages,
  productConfig,
} from '../../product/config'
import {
  fillRegisterForm,
  submitRegister,
  waitForSignedIn,
} from '../../ui'
import type { VerifyContext } from './context'

export async function runResendSteps(context: VerifyContext): Promise<void> {
  await runSuccessfulResendStep(context)
  await runUnauthorizedResendStep(context)
}

async function runSuccessfulResendStep(
  context: VerifyContext,
): Promise<void> {
  const { scenario, page, viewport, email } = context
  await scenario.step(
    'resends after the cooldown, sends a fresh link, and locks the button for 60 seconds',
    async () => {
      const previousMessage = await waitForLatestMessageForRecipient(email)
      const previousToken = verificationTokenFromMessage(previousMessage)
      await runSql(
        `update email_verification_tokens
         set created_at = now() - interval '2 minutes'
         where user_id = (select id from users where email = '${email}')`,
      )
      await page.clock.install()
      const resendButton = page.getByRole('button', {
        name: messages.resendVerification,
        exact: true,
      })
      const requestPromise = page.waitForRequest(
        (request) =>
          request.method() === 'POST' &&
          new URL(request.url()).pathname === '/api/auth/resend-verification',
      )
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/resend-verification',
      )
      await resendButton.click()
      const request = await requestPromise
      const payload = request.postDataJSON() as { email?: unknown }
      assertEqual(payload.email, email, 'resend request email')
      const response = await responsePromise
      assertEqual(response.status(), 204, 'resend response status')
      const resentMessage = await waitForNewMessageForRecipient(
        email,
        previousMessage.ID,
      )
      const resentLink = verificationLinkFromMessage(resentMessage)
      const resentToken = verificationTokenFromMessage(resentMessage)
      assertEqual(
        resentToken !== previousToken,
        true,
        'resend issues a fresh verification token',
      )
      context.verificationLink = resentLink
      await assertText(
        page
          .getByRole('status')
          .filter({ hasText: messages.resendVerificationSent }),
        messages.resendVerificationSent,
        'resend sent confirmation',
      )
      assertEqual(
        await resendButton.isDisabled(),
        true,
        'resend button disabled during cooldown',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-resend-sent`,
      )
      await page.clock.fastForward(59_000)
      assertEqual(
        await resendButton.isDisabled(),
        true,
        'resend button disabled before cooldown elapses',
      )
      await page.clock.fastForward(1_000)
      await resendButton.click({ trial: true, timeout: 5_000 })
      assertEqual(
        await resendButton.isDisabled(),
        false,
        'resend button enabled after cooldown',
      )
      await assertCount(resendButton, 1, 'single resend button')
    },
  )
}

async function runUnauthorizedResendStep({
  scenario,
  browser,
  viewport,
  runId,
}: VerifyContext): Promise<void> {
  await scenario.step(
    'signs out with the session-expired notice when resend returns 401',
    async () => {
      const signedOutContext = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        baseURL: baseUrl,
      })
      try {
        const page = await signedOutContext.newPage()
        const email = `verify-resend-unauthorized-${viewport.label}-${runId}@example.com`
        await page.goto(`${baseUrl}/register`, {
          waitUntil: 'domcontentloaded',
        })
        await waitVisible(
          page.getByRole('heading', {
            name: messages.registerHeading,
            exact: true,
          }),
          'register heading for resend unauthorized journey',
        )
        await fillRegisterForm(page, email, acceptancePassword)
        await submitRegister(page)
        await waitForSignedIn(page, email)
        await page.waitForURL(
          (url) => url.pathname === productConfig.homePath,
        )
        const resendButton = page.getByRole('button', {
          name: messages.resendVerification,
          exact: true,
        })
        await waitVisible(resendButton, 'resend button for unauthorized journey')
        await page.evaluate(async () => {
          await fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'X-CSRF': '1' },
          })
        })
        await page.route('**/api/auth/resend-verification', (route) =>
          route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({
              error: {
                code: 'unauthorized',
                message: 'Authentication is required.',
              },
            }),
          }),
        )
        try {
          await resendButton.click()
          await waitVisible(
            page.getByRole('heading', {
              name: messages.loginHeading,
              exact: true,
            }),
            'login heading after resend 401',
          )
          assertPath(page, '/login', 'resend 401 login path')
          await assertText(
            page.getByText(messages.sessionExpired, { exact: true }),
            messages.sessionExpired,
            'resend 401 session-expired notice',
          )
          await waitDetached(
            page.getByText(messages.verificationNotice, { exact: true }),
            'verification notice after resend 401',
          )
        } finally {
          await page.unroute('**/api/auth/resend-verification')
        }
        const meStatus = await page.evaluate(async () => {
          const response = await fetch('/api/auth/me', {
            credentials: 'same-origin',
          })
          return response.status
        })
        assertEqual(meStatus, 401, 'signed-out session after resend 401')
        await scenario.screenshot(
          page,
          `auth-${viewport.label}-verify-resend-401`,
        )
      } finally {
        await signedOutContext.close()
      }
    },
  )
}
