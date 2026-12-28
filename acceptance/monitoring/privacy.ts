import type { Page } from 'playwright'
import { assertEqual, type Scenario } from '../assertions'
import { acceptancePassword, type Viewport } from '../config'
import { fetchOverviewFromPage } from './api'
import { assertOverviewContract } from './contract'

export async function runOverviewPrivacyStep(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
  secretTitle: string,
  secretBody: string,
  noteId: string,
): Promise<void> {
  await scenario.step(
    'returns the live overview contract with no cache and no sensitive data',
    async () => {
      const response = await fetchOverviewFromPage(page)
      assertEqual(response.status, 200, 'admin overview status')
      assertEqual(response.cacheControl, 'no-store', 'overview cache-control')
      assertOverviewContract(response, viewport)
      const secrets = [
        adminEmail,
        acceptancePassword,
        secretTitle,
        secretBody,
        noteId,
      ]
      for (const secret of secrets) {
        assertEqual(
          response.text.includes(secret),
          false,
          `overview leaks ${secret}`,
        )
      }
      const mainText = await page.locator('main.monitoring-main').innerText()
      for (const secret of [
        adminEmail,
        acceptancePassword,
        secretTitle,
        secretBody,
      ]) {
        assertEqual(
          mainText.includes(secret),
          false,
          `monitoring screen leaks ${secret}`,
        )
      }
      const routes = await page
        .locator('.monitoring-table-wrap code')
        .allTextContents()
      for (const route of routes) {
        assertEqual(
          /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(
            route,
          ),
          false,
          `raw UUID in endpoint route ${route}`,
        )
        assertEqual(route.includes('?'), false, `query string in route ${route}`)
      }
      const operationLabels = await page
        .locator('[data-database-operation] code')
        .allTextContents()
      for (const label of operationLabels) {
        assertEqual(
          /^[a-z][a-z0-9_]*$/.test(label),
          true,
          `fixed database operation label ${label}`,
        )
      }
    },
  )
}
