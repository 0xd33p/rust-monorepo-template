import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  type Scenario,
} from '../../assertions'
import { acceptancePassword, messages, type Viewport } from '../../config'
import { registerAndWait, signOut } from '../../ui'

export async function runMemberGatingStep(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  const memberEmail = `admin-member-${viewport.label}-${runId}@example.com`

  await scenario.step(
    'hides admin controls from a member and keeps the server authoritative',
    async () => {
      await signOut(page)
      await registerAndWait(page, memberEmail, acceptancePassword)
      await assertCount(
        page.getByRole('button', { name: messages.adminNav, exact: true }),
        0,
        'admin nav for member',
      )
      const results = await page.evaluate(async () => {
        const roles = await fetch('/api/roles', { credentials: 'same-origin' })
        const permissions = await fetch('/api/permissions', {
          credentials: 'same-origin',
        })
        const create = await fetch('/api/roles', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF': '1',
          },
          body: JSON.stringify({ name: 'Forbidden role', permissions: [] }),
        })
        const readError = async (response: Response) => {
          const body = (await response.json()) as {
            error?: { code?: string }
          }
          return { status: response.status, code: body.error?.code ?? '' }
        }
        return [
          await readError(roles),
          await readError(permissions),
          await readError(create),
        ]
      })
      for (const result of results) {
        assertEqual(result.status, 403, 'member management endpoint status')
        assertEqual(result.code, 'forbidden', 'member management error code')
      }
      await scenario.screenshot(page, `admin-${viewport.label}-member-hidden`)
    },
  )
}
