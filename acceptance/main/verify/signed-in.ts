import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertPath,
  assertText,
  waitDetached,
  waitVisible,
} from '../../assertions'
import { messages } from '../../config'
import { productConfig } from '../../product/config'
import { waitForAlert, waitForSignedIn } from '../../ui'
import type { VerifyContext } from './context'

async function assertNoticeGone(page: Page, label: string): Promise<void> {
  await waitDetached(
    page.getByText(messages.verificationNotice, { exact: true }),
    `verification notice ${label}`,
  )
  await assertCount(
    page.getByRole('button', {
      name: messages.resendVerification,
      exact: true,
    }),
    0,
    `resend button ${label}`,
  )
}

export async function runSignedInSteps({
  scenario,
  page,
  viewport,
  email,
  verificationLink,
  verifyRequests,
}: VerifyContext): Promise<void> {
  await scenario.step(
    'verifies while signed in, refreshes the User, and continues to the product',
    async () => {
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/verify-email',
      )
      await page.goto(verificationLink, { waitUntil: 'domcontentloaded' })
      const response = await responsePromise
      assertEqual(response.status(), 204, 'signed-in verification status')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.verifyHeading,
          exact: true,
        }),
        'signed-in verify heading',
      )
      await assertText(
        page.getByRole('status').filter({ hasText: messages.verifySuccess }),
        messages.verifySuccess,
        'signed-in verification success notice',
      )
      const continueLink = page.getByRole('link', {
        name: `Tiếp tục tới ${productConfig.name}`,
        exact: true,
      })
      await waitVisible(continueLink, 'signed-in continue link')
      assertEqual(
        await continueLink.getAttribute('href'),
        productConfig.homePath,
        'signed-in continue link href',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-signed-in-success`,
      )

      const current = await page.evaluate(async () => {
        const me = await fetch('/api/auth/me', {
          credentials: 'same-origin',
        })
        const body = (await me.json()) as { email_verified?: unknown }
        return { status: me.status, email_verified: body.email_verified }
      })
      assertEqual(current.status, 200, 'signed-in session after verification')
      assertEqual(
        current.email_verified,
        true,
        'signed-in User refreshed as verified',
      )

      await continueLink.click()
      await page.waitForURL(
        (url) => url.pathname === productConfig.homePath,
      )
      assertPath(page, productConfig.homePath, 'continue link product path')
      await assertNoticeGone(page, 'after verification')

      await page.reload({ waitUntil: 'domcontentloaded' })
      await waitForSignedIn(page, email)
      assertPath(page, productConfig.homePath, 'product path after refresh')
      await assertNoticeGone(page, 'after verified reload')
      const afterRefresh = await page.evaluate(async () => {
        const me = await fetch('/api/auth/me', {
          credentials: 'same-origin',
        })
        const body = (await me.json()) as { email_verified?: unknown }
        return { status: me.status, email_verified: body.email_verified }
      })
      assertEqual(afterRefresh.status, 200, 'session after refresh')
      assertEqual(
        afterRefresh.email_verified,
        true,
        'verified state persists after refresh',
      )
    },
  )

  await scenario.step(
    'rejects a used link with the generic invalid-link copy',
    async () => {
      const before = verifyRequests.length
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/auth/verify-email',
      )
      await page.goto(verificationLink, { waitUntil: 'domcontentloaded' })
      const response = await responsePromise
      assertEqual(response.status(), 400, 'used verification link status')
      const body = (await response.json()) as {
        error?: { code?: string; field?: string }
      }
      assertEqual(
        body.error?.code,
        'invalid_verification_token',
        'used verification link error code',
      )
      assertEqual(
        body.error?.field,
        'token',
        'used verification link error field',
      )
      await waitForAlert(
        page,
        messages.verifyInvalidLink,
        'used verification link copy',
      )
      assertEqual(
        verifyRequests.length > before,
        true,
        'used verification link issued a request',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-used-token`,
      )
    },
  )
}
