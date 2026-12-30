import {
  assertEqual,
  assertPath,
  waitVisible,
} from '../../assertions'
import { baseUrl, messages } from '../../config'
import { assertCenteredAuthCard, waitForAlert } from '../../ui'
import type { VerifyContext } from './context'

export async function runErrorSteps({
  scenario,
  page,
  viewport,
  verifyRequests,
}: VerifyContext): Promise<void> {
  await scenario.step(
    'shows invalid-link copy for missing and malformed tokens without a request',
    async () => {
      const requestsBefore = verifyRequests.length
      for (const [suffix, label] of [
        ['', 'missing'],
        ['#token=short', 'malformed'],
      ] as const) {
        await page.goto(`${baseUrl}/verify-email${suffix}`, {
          waitUntil: 'domcontentloaded',
        })
        await waitVisible(
          page.getByRole('heading', {
            name: messages.verifyHeading,
            exact: true,
          }),
          `verify heading for ${label} token`,
        )
        await assertCenteredAuthCard(page, `verify-${viewport.label}`)
        await waitForAlert(
          page,
          messages.verifyInvalidLink,
          `verify ${label} token error`,
        )
        const back = page.getByRole('link', {
          name: messages.verifyBack,
          exact: true,
        })
        await waitVisible(back, `verify ${label} back link`)
        assertEqual(
          await back.getAttribute('href'),
          '/login',
          `verify ${label} back link href`,
        )
        if (label === 'missing') {
          await scenario.screenshot(
            page,
            `auth-${viewport.label}-verify-missing-token`,
          )
        }
      }
      await page.waitForTimeout(150)
      assertEqual(
        verifyRequests.length,
        requestsBefore,
        'no verify request sent for missing or malformed token',
      )
      await page
        .getByRole('link', { name: messages.verifyBack, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.loginHeading,
          exact: true,
        }),
        'login heading from verify back link',
      )
      assertPath(page, '/login', 'login path from verify back link')
    },
  )
}
