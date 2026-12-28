import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertText,
  waitVisible,
  type Scenario,
} from '../assertions'
import { acceptancePassword, messages, type Viewport } from '../config'
import {
  createNoteAsAdmin,
  fetchOverviewFromPage,
  isOverviewRequestUrl,
} from './api'
import { assertOverviewContract } from './contract'
import { assertWindowSelected, runWindowSwitching } from './windows'

export async function openMonitoringForAdmin(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
  runId: string,
): Promise<void> {
  const secretTitle = `Giám sát bí mật ${viewport.label} ${runId}`
  const secretBody = `Nội dung bí mật ${viewport.label} ${runId}`
  let noteId = ''

  await scenario.step(
    'shows admin nav, opens Giám sát lazily, and renders the overview',
    async () => {
      const created = await createNoteAsAdmin(page, secretTitle, secretBody)
      noteId = created.id
      await waitVisible(
        page.getByRole('button', { name: messages.adminNav, exact: true }),
        'admin nav for admin',
      )
      await waitVisible(
        page.getByRole('button', { name: messages.monitoringNav, exact: true }),
        'monitoring nav for admin',
      )
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          isOverviewRequestUrl(response.url()),
      )
      await page
        .getByRole('button', { name: messages.monitoringNav, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 200, 'overview response status')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringHeading,
          exact: true,
        }),
        'monitoring heading',
      )
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        messages.monitoringStable,
        'monitoring service status',
      )
      await waitVisible(
        page.getByText(messages.monitoringUpdatedLabel),
        'monitoring last-updated label',
      )
      await waitVisible(
        page.getByRole('group', {
          name: messages.monitoringWindowGroup,
        }),
        'monitoring window selector',
      )
      for (const label of [
        messages.monitoringWindow5m,
        messages.monitoringWindow15m,
        messages.monitoringWindow1h,
      ]) {
        await waitVisible(
          page.getByRole('button', { name: label, exact: true }),
          `window option ${label}`,
        )
      }
      await assertWindowSelected(page, messages.monitoringWindow5m, '5 phút')
      for (const label of messages.monitoringKpiLabels) {
        await waitVisible(page.getByText(label, { exact: true }), `KPI ${label}`)
      }
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringChartsHeading,
          exact: true,
        }),
        messages.monitoringChartsHeading,
        'monitoring charts heading',
      )
      for (const title of messages.monitoringChartTitles) {
        await waitVisible(
          page.getByRole('heading', { name: title, exact: true }),
          `chart ${title}`,
        )
      }
      await assertCount(
        page.locator('.monitoring-chart-card'),
        messages.monitoringChartTitles.length,
        'chart card count',
      )
      await assertCount(
        page.locator('.monitoring-chart-svg'),
        messages.monitoringChartTitles.length,
        'chart svg count',
      )
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringResourcesHeading,
          exact: true,
        }),
        messages.monitoringResourcesHeading,
        'monitoring resources heading',
      )
      for (const label of [
        messages.monitoringProcessHeading,
        messages.monitoringDatabaseHeading,
        messages.monitoringCpuLabel,
        messages.monitoringMemoryLabel,
        messages.monitoringThreadsLabel,
        messages.monitoringOpenFdsLabel,
        messages.monitoringPoolUsageLabel,
        messages.monitoringPoolActiveLabel,
        messages.monitoringPoolIdleLabel,
        messages.monitoringPoolMaxLabel,
      ]) {
        await waitVisible(page.getByText(label, { exact: true }), label)
      }
      const resourceValues = await page
        .locator('.monitoring-resource-list dd')
        .allTextContents()
      assertEqual(resourceValues.length, 8, 'resource telemetry value count')
      for (const value of resourceValues) {
        assertEqual(
          value.trim() === messages.monitoringUnavailable,
          false,
          `resource telemetry value ${value}`,
        )
      }
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringEndpointsHeading,
          exact: true,
        }),
        messages.monitoringEndpointsHeading,
        'monitoring endpoint heading',
      )
      await waitVisible(
        page.locator('.monitoring-table-wrap tbody tr').first(),
        'endpoint table row',
      )
      await scenario.screenshot(
        page,
        `monitoring-${viewport.label}-overview`,
      )
    },
  )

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
      for (const secret of [adminEmail, acceptancePassword, secretTitle, secretBody]) {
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
          /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(route),
          false,
          `raw UUID in endpoint route ${route}`,
        )
        assertEqual(route.includes('?'), false, `query string in route ${route}`)
      }
    },
  )

  await runWindowSwitching(scenario, page)
}
