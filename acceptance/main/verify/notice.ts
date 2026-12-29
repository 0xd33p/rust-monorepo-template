import type { Locator, Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertText,
  waitDetached,
  waitVisible,
} from '../../assertions'
import { messages, productConfig } from '../../product/config'
import { waitForAlert } from '../../ui'
import type { VerifyContext } from './context'

function resendButtonFor(page: Page): Locator {
  return page.getByRole('button', {
    name: messages.resendVerification,
    exact: true,
  })
}

async function clickWithMockedFailure(
  page: Page,
  button: Locator,
  failure: { status: number; code: string; message: string },
  expected: string,
  label: string,
): Promise<void> {
  await page.route('**/api/auth/resend-verification', (route) =>
    route.fulfill({
      status: failure.status,
      contentType: 'application/json',
      body: JSON.stringify({
        error: { code: failure.code, message: failure.message },
      }),
    }),
  )
  try {
    await button.click()
    await waitForAlert(page, expected, label)
  } finally {
    await page.unroute('**/api/auth/resend-verification')
  }
}

export async function runNoticeSteps({
  scenario,
  page,
  viewport,
  email,
}: VerifyContext): Promise<void> {
  await scenario.step(
    'shows the verification notice above product routes and maps resend errors',
    async () => {
      await waitVisible(
        page.getByText(messages.verificationNotice, { exact: true }),
        'unverified notice',
      )
      assertEqual(
        new URL(page.url()).pathname,
        productConfig.homePath,
        'notice product path',
      )
      const noticeBox = await page
        .getByText(messages.verificationNotice, { exact: true })
        .boundingBox()
      const headingBox = await page
        .getByRole('heading', { name: messages.notesHeading, exact: true })
        .boundingBox()
      assertEqual(
        noticeBox !== null &&
          headingBox !== null &&
          noticeBox.y < headingBox.y,
        true,
        'verification notice above product content',
      )
      const resendButton = resendButtonFor(page)
      await waitVisible(resendButton, 'resend verification button')
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-notice`,
      )

      await clickWithMockedFailure(
        page,
        resendButton,
        {
          status: 503,
          code: 'service_unavailable',
          message: 'The service is temporarily unavailable.',
        },
        messages.resendVerificationUnavailable,
        'resend unavailable error',
      )
      await clickWithMockedFailure(
        page,
        resendButton,
        {
          status: 500,
          code: 'internal_error',
          message: 'An unexpected error occurred.',
        },
        messages.resendVerificationError,
        'resend generic error',
      )
      await waitDetached(
        page.getByRole('alert').filter({
          hasText: messages.resendVerificationUnavailable,
        }),
        'resend unavailable error after generic error',
      )
      assertEqual(
        await resendButton.isDisabled(),
        false,
        'resend button enabled after errors',
      )
    },
  )

  await scenario.step(
    'resends with the signed-in email and locks the button for the cooldown',
    async () => {
      await page.clock.install()
      const resendButton = resendButtonFor(page)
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
