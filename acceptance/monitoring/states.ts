import type { Page, Response } from 'playwright'
import {
  assertEqual,
  assertText,
  waitDetached,
  waitVisible,
  type Scenario,
} from '../assertions'
import { messages, type Viewport } from '../config'
import { isOverviewRequestUrl, OVERVIEW_PATH } from './api'

function isOverviewResponse(response: Response): boolean {
  return (
    response.request().method() === 'GET' && isOverviewRequestUrl(response.url())
  )
}

function isOverviewRequest(request: { method(): string; url(): string }): boolean {
  return request.method() === 'GET' && isOverviewRequestUrl(request.url())
}

async function openNotesView(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Ghi chú', exact: true }).click()
  await waitVisible(
    page.getByRole('heading', { name: messages.notesHeading, exact: true }),
    'notes heading',
  )
}

async function openMonitoringView(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: messages.monitoringNav, exact: true })
    .click()
  await waitVisible(
    page.getByRole('heading', { name: messages.monitoringHeading, exact: true }),
    'monitoring heading',
  )
}

export async function runScreenStates(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
): Promise<void> {
  const overviewRequests: string[] = []
  page.on('request', (request) => {
    if (isOverviewRequest(request)) {
      overviewRequests.push(request.url())
    }
  })

  await scenario.step(
    'polls every 5 seconds, pauses, resumes, and keeps stale data on failure',
    async () => {
      await page.waitForResponse(isOverviewResponse, { timeout: 9_000 })
      await waitVisible(
        page.getByRole('button', { name: messages.monitoringPause, exact: true }),
        'pause polling button',
      )

      await page
        .getByRole('button', { name: messages.monitoringPause, exact: true })
        .click()
      await waitVisible(
        page.getByRole('button', { name: messages.monitoringResume, exact: true }),
        'resume polling button',
      )
      const pausedCount = overviewRequests.length
      await page.waitForTimeout(5_600)
      assertEqual(
        overviewRequests.length,
        pausedCount,
        'overview requests while paused',
      )

      const resumed = page.waitForResponse(isOverviewResponse, { timeout: 6_000 })
      await page
        .getByRole('button', { name: messages.monitoringResume, exact: true })
        .click()
      assertEqual((await resumed).status(), 200, 'resumed overview status')

      await page.route(`**${OVERVIEW_PATH}`, (route) => route.abort())
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      await waitVisible(
        page.getByText(new RegExp(messages.monitoringStalePrefix)),
        'stale data notice',
      )
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        messages.monitoringStable,
        'stale screen keeps last data',
      )
      await scenario.screenshot(page, `monitoring-${viewport.label}-stale`)
      await page.unroute(`**${OVERVIEW_PATH}`)

      const recovered = page.waitForResponse(isOverviewResponse, { timeout: 5_000 })
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      assertEqual((await recovered).status(), 200, 'recovered overview status')
      await waitDetached(
        page.getByText(new RegExp(messages.monitoringStalePrefix)),
        'stale data notice after recovery',
      )
    },
  )

  await scenario.step(
    'does not poll while Notes or Admin views are active',
    async () => {
      await openNotesView(page)
      const countWhileNotes = overviewRequests.length
      await page.waitForTimeout(5_600)
      assertEqual(
        overviewRequests.length,
        countWhileNotes,
        'overview requests while Notes is active',
      )

      await page
        .getByRole('button', { name: messages.adminNav, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        'admin roles heading',
      )
      const countWhileAdmin = overviewRequests.length
      await page.waitForTimeout(5_600)
      assertEqual(
        overviewRequests.length,
        countWhileAdmin,
        'overview requests while Admin is active',
      )
    },
  )

  await scenario.step(
    'shows loading, error with retry, and empty states',
    async () => {
      await page.route(`**${OVERVIEW_PATH}`, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 700))
        await route.continue()
      })
      await openMonitoringView(page)
      await waitVisible(
        page.getByText(messages.monitoringLoading, { exact: true }),
        'monitoring loading state',
      )
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        'monitoring after delayed load',
      )
      await page.unroute(`**${OVERVIEW_PATH}`)

      await openNotesView(page)
      await page.route(`**${OVERVIEW_PATH}`, (route) => route.abort())
      await openMonitoringView(page)
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringErrorHeading,
          exact: true,
        }),
        'monitoring error state',
      )
      await page
        .getByRole('button', { name: messages.monitoringRetry, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringErrorHeading,
          exact: true,
        }),
        'monitoring error state while retry is blocked',
      )
      await scenario.screenshot(page, `monitoring-${viewport.label}-error`)
      await page.unroute(`**${OVERVIEW_PATH}`)
      await page
        .getByRole('button', { name: messages.monitoringRetry, exact: true })
        .click()
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        'monitoring recovered after retry',
      )

      await openNotesView(page)
      const emptyPayload = {
        collected_at: new Date().toISOString(),
        service: {
          status: 'ok',
          version: '0.1.0',
          uptime_seconds: 1,
          database_ready: true,
        },
        http: {
          request_rate: 0,
          latency_ms: { p50: 0, p95: 0, p99: 0 },
          rate_5xx: 0,
          in_flight_requests: 0,
          count_429: 0,
        },
        endpoints: [],
      }
      await page.route(`**${OVERVIEW_PATH}`, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(emptyPayload),
        }),
      )
      await openMonitoringView(page)
      await waitVisible(
        page.getByText(messages.monitoringEmpty, { exact: true }),
        'monitoring empty state',
      )
      await scenario.screenshot(page, `monitoring-${viewport.label}-empty`)
      await page.unroute(`**${OVERVIEW_PATH}`)
      const restored = page.waitForResponse(isOverviewResponse, { timeout: 5_000 })
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      assertEqual((await restored).status(), 200, 'restored overview status')
    },
  )
}
