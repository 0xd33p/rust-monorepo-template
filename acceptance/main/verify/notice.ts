import type { Locator, Page } from 'playwright'
import {
  assertEqual,
  waitDetached,
  waitVisible,
} from '../../assertions'
import {
  baseUrl,
  messages,
  productConfig,
} from '../../product/config'
import { assertShadcnButton, waitForAlert } from '../../ui'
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
}: VerifyContext): Promise<void> {
  await scenario.step(
    'shows the verification notice on signed-in pages and maps resend errors',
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
      await waitVisible(
        page.getByRole('heading', { name: messages.notesHeading, exact: true }),
        'product heading below verification notice',
      )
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
      await assertShadcnButton(resendButton, 'resend verification button', 'sm')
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

      await page.goto(`${baseUrl}/change-password`, {
        waitUntil: 'domcontentloaded',
      })
      await waitVisible(
        page.getByRole('heading', {
          name: messages.changeHeading,
          exact: true,
        }),
        'change password heading with notice',
      )
      await waitVisible(
        page.getByText(messages.verificationNotice, { exact: true }),
        'unverified notice on change password',
      )
      await waitVisible(
        resendButtonFor(page),
        'resend verification button on change password',
      )
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-notice-change-password`,
      )
      await page.goto(`${baseUrl}${productConfig.homePath}`, {
        waitUntil: 'domcontentloaded',
      })
      await waitVisible(
        page.getByText(messages.verificationNotice, { exact: true }),
        'unverified notice after returning to product',
      )
    },
  )
}
