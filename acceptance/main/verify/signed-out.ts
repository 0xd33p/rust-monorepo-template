import {
  assertEqual,
  assertPath,
  assertText,
  waitVisible,
} from '../../assertions'
import { registerUserViaApi } from '../../api'
import {
  baseUrl,
  messages,
  type Viewport,
} from '../../config'
import { runSql } from '../../database'
import {
  verificationLinkFromMessage,
  waitForLatestMessageForRecipient,
} from '../../mailpit'
import type { VerifyContext } from './context'

export async function runSignedOutSteps({
  scenario,
  browser,
  viewport,
  runId,
}: VerifyContext): Promise<void> {
  const signedOutContext = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: baseUrl,
  })
  try {
    const page = await signedOutContext.newPage()
    await runSignedOutSuccessStep(scenario, page, viewport, runId)
    await runExpiredTokenStep(scenario, page, viewport, runId)
  } finally {
    await signedOutContext.close()
  }
}

async function runSignedOutSuccessStep(
  scenario: VerifyContext['scenario'],
  page: VerifyContext['page'],
  viewport: Viewport,
  runId: string,
): Promise<void> {
  await scenario.step(
    'verifies a signed-out link and offers a sign-in link',
    async () => {
      const email = `verify-signed-out-${viewport.label}-${runId}@example.com`
      await registerUserViaApi(email)
      const message = await waitForLatestMessageForRecipient(email)
      const link = verificationLinkFromMessage(message)

      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/verify-email',
      )
      await page.goto(link, { waitUntil: 'domcontentloaded' })
      const response = await responsePromise
      assertEqual(response.status(), 204, 'signed-out verification status')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.verifyHeading,
          exact: true,
        }),
        'signed-out verify heading',
      )
      await assertText(
        page.getByRole('status').filter({ hasText: messages.verifySuccess }),
        messages.verifySuccess,
        'signed-out verification success notice',
      )
      const signInLink = page.getByRole('link', {
        name: messages.loginHeading,
        exact: true,
      })
      await waitVisible(signInLink, 'signed-out verification sign-in link')
      assertEqual(
        await signInLink.getAttribute('href'),
        '/login',
        'signed-out sign-in link href',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-signed-out-success`,
      )
      const meStatus = await page.evaluate(
        async () =>
          (
            await fetch('/api/auth/me', { credentials: 'same-origin' })
          ).status,
      )
      assertEqual(meStatus, 401, 'signed-out verification creates no session')
      await signInLink.click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.loginHeading,
          exact: true,
        }),
        'login heading from verification sign-in link',
      )
      assertPath(page, '/login', 'login path from verification sign-in link')
    },
  )
}

async function runExpiredTokenStep(
  scenario: VerifyContext['scenario'],
  page: VerifyContext['page'],
  viewport: Viewport,
  runId: string,
): Promise<void> {
  await scenario.step(
    'shows the invalid-link copy for an expired verification link',
    async () => {
      const email = `verify-expired-${viewport.label}-${runId}@example.com`
      await registerUserViaApi(email)
      const message = await waitForLatestMessageForRecipient(email)
      const link = verificationLinkFromMessage(message)
      await runSql(
        `update email_verification_tokens set created_at = now() - interval '25 hours', expires_at = now() - interval '1 hour' where user_id = (select id from users where email = '${email}')`,
      )

      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/verify-email',
      )
      await page.goto(link, { waitUntil: 'domcontentloaded' })
      const response = await responsePromise
      assertEqual(response.status(), 400, 'expired verification link status')
      const body = (await response.json()) as {
        error?: { code?: string; field?: string }
      }
      assertEqual(
        body.error?.code,
        'invalid_verification_token',
        'expired verification link error code',
      )
      assertEqual(
        body.error?.field,
        'token',
        'expired verification link error field',
      )
      await assertText(
        page.getByRole('alert').filter({ hasText: messages.verifyInvalidLink }),
        messages.verifyInvalidLink,
        'expired verification link copy',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-expired-token`,
      )
    },
  )
}
