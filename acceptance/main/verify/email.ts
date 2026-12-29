import {
  assertEqual,
  assertPath,
  waitVisible,
} from '../../assertions'
import { acceptancePassword, baseUrl, messages } from '../../config'
import {
  verificationLinkFromMessage,
  verificationTokenFromMessage,
  waitForLatestMessageForRecipient,
} from '../../mailpit'
import { productConfig } from '../../product/config'
import {
  fillRegisterForm,
  submitRegister,
  waitForSignedIn,
} from '../../ui'
import type { VerifyContext } from './context'

export async function runEmailSteps(context: VerifyContext): Promise<void> {
  const { scenario, page, viewport, email } = context

  await scenario.step(
    'registers a User and receives a Vietnamese verification email',
    async () => {
      await page.goto(`${baseUrl}/register`, {
        waitUntil: 'domcontentloaded',
      })
      await waitVisible(
        page.getByRole('heading', {
          name: messages.registerHeading,
          exact: true,
        }),
        'register heading for verification journey',
      )
      await fillRegisterForm(page, email, acceptancePassword)
      await submitRegister(page)
      await waitForSignedIn(page, email)
      await page.waitForURL(
        (url) => url.pathname === productConfig.homePath,
      )
      assertPath(page, productConfig.homePath, 'register landing path')
      const verified = await page.evaluate(async () => {
        const response = await fetch('/api/auth/me', {
          credentials: 'same-origin',
        })
        const body = (await response.json()) as { email_verified?: unknown }
        return body.email_verified
      })
      assertEqual(verified, false, 'new User starts unverified')

      const message = await waitForLatestMessageForRecipient(email)
      assertEqual(
        message.Subject,
        messages.verifyEmailSubject,
        'verification email subject',
      )
      assertEqual(message.To[0]?.Address, email, 'verification email recipient')
      assertEqual(
        message.Text.includes(messages.verifyEmailLifetime),
        true,
        'verification email lifetime copy',
      )
      assertEqual(
        message.Text.includes('hết hạn'),
        true,
        'verification email expiry copy',
      )
      const link = verificationLinkFromMessage(message)
      assertEqual(
        link.startsWith(`${baseUrl}/verify-email#token=`),
        true,
        'verification email fragment link',
      )
      assertEqual(
        verificationTokenFromMessage(message).length >= 43,
        true,
        'verification email token length',
      )
      context.verificationLink = link
      await scenario.screenshot(
        page,
        `auth-${viewport.label}-verify-registered`,
      )
    },
  )
}
