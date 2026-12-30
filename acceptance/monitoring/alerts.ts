import type { Page } from 'playwright'
import {
  assertEqual,
  waitVisible,
  type Scenario,
} from '../assertions'
import { messages, type Viewport } from '../config'
import { assertShadcnBadge } from '../ui'
import { OVERVIEW_ROUTE, isOverviewRequestUrl } from './api'
import { windowedOverviewPayload } from './payloads'

function isOverviewResponse(response: {
  request(): { method(): string }
  url(): string
}): boolean {
  return (
    response.request().method() === 'GET' && isOverviewRequestUrl(response.url())
  )
}

function payloadWithAlerts(
  alerts: Array<{
    code: string
    severity: 'warning' | 'critical'
    task: string | null
  }>,
) {
  return { ...windowedOverviewPayload('5m'), alerts }
}

async function refreshMonitoring(page: Page): Promise<void> {
  const refreshed = page.waitForResponse(isOverviewResponse)
  await page
    .getByRole('button', { name: messages.monitoringRefresh, exact: true })
    .click()
  assertEqual((await refreshed).status(), 200, 'refreshed overview status')
}

export async function runAlertStates(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
): Promise<void> {
  await scenario.step(
    'shows green, warning, and critical alert states with Vietnamese copy',
    async () => {
      await page.route(OVERVIEW_ROUTE, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(payloadWithAlerts([])),
        }),
      )
      try {
        await refreshMonitoring(page)
        const normal = page.locator('[data-alert-state="normal"]')
        await waitVisible(normal, 'normal alert state')
        const normalBadge = normal.getByText(messages.monitoringAlertsStable, {
          exact: true,
        })
        await waitVisible(normalBadge, 'normal alert badge')
        await assertShadcnBadge(normalBadge, 'normal alert badge')
        await waitVisible(
          normal.getByText(messages.monitoringAlertsStableCopy, {
            exact: true,
          }),
          'normal alert copy',
        )
      } finally {
        await page.unroute(OVERVIEW_ROUTE)
      }

      await page.route(OVERVIEW_ROUTE, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            payloadWithAlerts([
              {
                code: 'high_5xx_rate',
                severity: 'warning',
                task: null,
              },
              {
                code: 'high_process_cpu',
                severity: 'warning',
                task: null,
              },
            ]),
          ),
        }),
      )
      try {
        await refreshMonitoring(page)
        const warning = page.locator('[data-alert-state="warning"]')
        await waitVisible(warning, 'warning alert state')
        const warningBadge = warning
          .locator('[data-alert-code="high_5xx_rate"]')
          .getByText(messages.monitoringAlertWarning, { exact: true })
        await waitVisible(warningBadge, 'warning alert badge')
        await assertShadcnBadge(warningBadge, 'warning alert badge')
        await waitVisible(
          warning.getByText(messages.monitoringAlertHigh5xx, {
            exact: true,
          }),
          'warning alert copy',
        )
        await scenario.screenshot(
          page,
          `monitoring-${viewport.label}-alerts-warning`,
        )
      } finally {
        await page.unroute(OVERVIEW_ROUTE)
      }

      await page.route(OVERVIEW_ROUTE, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(
            payloadWithAlerts([
              {
                code: 'background_task_failed',
                severity: 'critical',
                task: 'session_cleanup',
              },
              {
                code: 'database_unavailable',
                severity: 'critical',
                task: null,
              },
            ]),
          ),
        }),
      )
      try {
        await refreshMonitoring(page)
        const critical = page.locator('[data-alert-state="critical"]')
        await waitVisible(critical, 'critical alert state')
        const criticalBadge = critical
          .getByText(messages.monitoringAlertCritical, {
            exact: true,
          })
          .first()
        await waitVisible(criticalBadge, 'critical alert badge')
        await assertShadcnBadge(criticalBadge, 'critical alert badge')
        await waitVisible(
          critical.getByText(messages.monitoringAlertBackgroundFailed, {
            exact: true,
          }),
          'critical background alert copy',
        )
        await waitVisible(
          critical.getByText(messages.monitoringAlertDatabaseUnavailable, {
            exact: true,
          }),
          'critical database alert copy',
        )
        await scenario.screenshot(
          page,
          `monitoring-${viewport.label}-alerts-critical`,
        )
      } finally {
        await page.unroute(OVERVIEW_ROUTE)
      }

      await refreshMonitoring(page)
      await waitVisible(
        page.locator('[data-alert-state]'),
        'restored alert panel',
      )
    },
  )
}
