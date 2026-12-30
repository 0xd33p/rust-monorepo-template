import type { Page } from 'playwright'
import { assertEqual, waitDetached, waitVisible, type Scenario } from '../assertions'
import { messages } from '../config'
import { OVERVIEW_PATH, OVERVIEW_ROUTE } from './api'
import { assertWindowPressed } from './design-system'
import { windowedOverviewPayload } from './payloads'

const TRAFFIC_CHART_SELECTOR =
  '[data-chart-card="traffic"] .recharts-line-curve'

async function trafficChartPath(page: Page): Promise<string> {
  const line = page.locator(TRAFFIC_CHART_SELECTOR).first()
  await line.waitFor({ state: 'attached' })
  await page.waitForFunction(
    (selector: string) => {
      const d = document.querySelector(selector)?.getAttribute('d') ?? ''
      return d.length > 0
    },
    TRAFFIC_CHART_SELECTOR,
  )
  return (await line.getAttribute('d')) ?? ''
}

async function waitForTrafficChartChange(
  page: Page,
  previous: string,
): Promise<string> {
  await page.waitForFunction(
    ({
      selector,
      previousPath,
    }: {
      selector: string
      previousPath: string
    }) => {
      const line = document.querySelector(selector)
      const d = line?.getAttribute('d') ?? ''
      return d.length > 0 && d !== previousPath
    },
    { selector: TRAFFIC_CHART_SELECTOR, previousPath: previous },
  )
  return trafficChartPath(page)
}

export async function assertWindowSelected(
  page: Page,
  label: string,
  expected: string,
): Promise<void> {
  await assertWindowPressed(page, label)
  await waitVisible(
    page.getByText(`${messages.monitoringKpiWindow} ${expected}`, {
      exact: true,
    }),
    `kpi window label ${expected}`,
  )
}

export async function runWindowSwitching(
  scenario: Scenario,
  page: Page,
): Promise<void> {
  await scenario.step(
    'switches time windows and updates charts and KPI values',
    async () => {
      let requestedWindow = ''
      await page.route(OVERVIEW_ROUTE, async (route) => {
        const url = new URL(route.request().url())
        const window = url.searchParams.get('window') ?? '5m'
        requestedWindow = window
        const payloadWindow =
          window === '15m' ? '15m' : window === '1h' ? '1h' : '5m'
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(windowedOverviewPayload(payloadWindow)),
        })
      })

      try {
        const path5m = await trafficChartPath(page)
        await page
          .getByRole('button', {
            name: messages.monitoringWindow15m,
            exact: true,
          })
          .click()
        await assertWindowSelected(
          page,
          messages.monitoringWindow15m,
          '15 phút',
        )
        await waitVisible(
          page.getByText('2.50 yêu cầu/giây', { exact: true }),
          '15m KPI value',
        )
        assertEqual(requestedWindow, '15m', 'requested 15m window')
        const healthyTask = page.locator(
          '[data-background-task="session_cleanup"][data-task-status="healthy"]',
        )
        await waitVisible(
          healthyTask.getByText(messages.monitoringBackgroundHealthy, {
            exact: true,
          }),
          'healthy background task after window switch',
        )
        const path15m = await waitForTrafficChartChange(page, path5m)
        assertEqual(
          path15m !== path5m,
          true,
          'traffic chart updates for 15m window',
        )

        await page
          .getByRole('button', {
            name: messages.monitoringWindow1h,
            exact: true,
          })
          .click()
        await assertWindowSelected(page, messages.monitoringWindow1h, '1 giờ')
        await waitVisible(
          page.getByText('0.50 yêu cầu/giây', { exact: true }),
          '1h KPI value',
        )
        assertEqual(requestedWindow, '1h', 'requested 1h window')
        const path1h = await waitForTrafficChartChange(page, path15m)
        assertEqual(
          path1h !== path15m,
          true,
          'traffic chart updates for 1h window',
        )

        await page
          .getByRole('button', {
            name: messages.monitoringWindow5m,
            exact: true,
          })
          .click()
        await assertWindowSelected(
          page,
          messages.monitoringWindow5m,
          '5 phút',
        )
        await waitVisible(
          page.getByText('1.25 yêu cầu/giây', { exact: true }),
          '5m KPI value',
        )
        assertEqual(requestedWindow, '5m', 'requested 5m window')
        const pathRestored = await waitForTrafficChartChange(page, path1h)
        assertEqual(
          pathRestored !== path1h,
          true,
          'traffic chart updates for 5m window',
        )
      } finally {
        await page.unroute(OVERVIEW_ROUTE)
      }

      const restored = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === OVERVIEW_PATH,
      )
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      assertEqual((await restored).status(), 200, 'restored overview status')
      await assertWindowSelected(page, messages.monitoringWindow5m, '5 phút')

      await page.route(OVERVIEW_ROUTE, (route) => route.abort())
      try {
        await page
          .getByRole('button', {
            name: messages.monitoringWindow15m,
            exact: true,
          })
          .click()
        await waitVisible(
          page.getByText(new RegExp(messages.monitoringStalePrefix)),
          'stale notice after failed window switch',
        )
        await assertWindowSelected(page, messages.monitoringWindow5m, '5 phút')
      } finally {
        await page.unroute(OVERVIEW_ROUTE)
      }
      const retried = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          new URL(response.url()).pathname === OVERVIEW_PATH,
      )
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      assertEqual((await retried).status(), 200, 'retried overview status')
      await waitDetached(
        page.getByText(new RegExp(messages.monitoringStalePrefix)),
        'stale notice after failed window switch recovery',
      )
    },
  )
}
