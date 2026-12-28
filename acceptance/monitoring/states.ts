import type { Page, Response } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertText,
  waitDetached,
  waitVisible,
  type Scenario,
} from '../assertions'
import { acceptancePassword, messages, type Viewport } from '../config'
import { leaveAdminToHomeWithLoading } from '../admin/shell'
import { productConfig } from '../product/config'
import {
  fillAdminLoginForm,
  openAdminPortal,
  submitAdminLogin,
  waitForAdminArea,
} from '../ui'
import { OVERVIEW_ROUTE, isOverviewRequestUrl } from './api'
import {
  assertMonitoringResumeDesignSystem,
  clickMonitoringRetry,
} from './design-system'
import { openAdminRolesView, openMonitoringView } from './navigation'
import { unavailableEmptyOverviewPayload } from './payloads'
import { runBackgroundTaskErrorStep } from './telemetry'

function isOverviewResponse(response: Response): boolean {
  return (
    response.request().method() === 'GET' && isOverviewRequestUrl(response.url())
  )
}

function isOverviewRequest(request: { method(): string; url(): string }): boolean {
  return request.method() === 'GET' && isOverviewRequestUrl(request.url())
}

export async function runScreenStates(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  adminEmail: string,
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
      await assertMonitoringResumeDesignSystem(page)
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

      await page.route(OVERVIEW_ROUTE, (route) => route.abort())
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      const staleNotice = page
        .getByRole('status')
        .filter({ hasText: messages.monitoringStalePrefix })
      await waitVisible(staleNotice, 'stale data notice')
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        messages.monitoringStable,
        'stale screen keeps last data',
      )
      await scenario.screenshot(page, `monitoring-${viewport.label}-stale`)
      await page.unroute(OVERVIEW_ROUTE)

      const recovered = page.waitForResponse(isOverviewResponse, { timeout: 5_000 })
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      assertEqual((await recovered).status(), 200, 'recovered overview status')
      await waitDetached(staleNotice, 'stale data notice after recovery')
    },
  )

  await scenario.step(
    'does not poll while another admin view or the product page is active',
    async () => {
      await openAdminRolesView(page)
      const countWhileAdmin = overviewRequests.length
      await page.waitForTimeout(5_600)
      assertEqual(
        overviewRequests.length,
        countWhileAdmin,
        'overview requests while Admin roles is active',
      )

      await leaveAdminToHomeWithLoading(page)
      assertEqual(
        new URL(page.url()).pathname,
        productConfig.homePath,
        'left admin to product home',
      )
      const countWhileProduct = overviewRequests.length
      await page.waitForTimeout(5_600)
      assertEqual(
        overviewRequests.length,
        countWhileProduct,
        'overview requests while product page is active',
      )

      await openAdminPortal(page)
      await fillAdminLoginForm(page, adminEmail, acceptancePassword)
      const login = await submitAdminLogin(page)
      assertEqual(login.status(), 200, 'admin re-login after leaving status')
      await waitForAdminArea(page)
      await page.waitForURL('**/admin/roles')
      await waitVisible(
        page.getByRole('heading', {
          name: messages.adminRolesHeading,
          exact: true,
        }),
        'admin roles heading after re-login',
      )
    },
  )

  await scenario.step(
    'shows loading, error with retry, and empty states',
    async () => {
      await page.route(OVERVIEW_ROUTE, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 700))
        await route.continue()
      })
      await openMonitoringView(page)
      await waitVisible(
        page
          .getByRole('status')
          .filter({ hasText: messages.monitoringLoading }),
        'monitoring loading state',
      )
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        'monitoring after delayed load',
      )
      await page.unroute(OVERVIEW_ROUTE)

      await openAdminRolesView(page)
      await page.route(OVERVIEW_ROUTE, (route) => route.abort())
      await openMonitoringView(page)
      await waitVisible(
        page
          .getByRole('alert')
          .filter({ hasText: messages.monitoringErrorHeading }),
        'monitoring error state',
      )
      await clickMonitoringRetry(page)
      await waitVisible(
        page
          .getByRole('alert')
          .filter({ hasText: messages.monitoringErrorHeading }),
        'monitoring error state while retry is blocked',
      )
      await scenario.screenshot(page, `monitoring-${viewport.label}-error`)
      await page.unroute(OVERVIEW_ROUTE)
      await clickMonitoringRetry(page)
      await waitVisible(
        page.getByRole('heading', {
          name: messages.monitoringStable,
          exact: true,
        }),
        'monitoring recovered after retry',
      )

      await openAdminRolesView(page)
      await page.route(OVERVIEW_ROUTE, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(unavailableEmptyOverviewPayload()),
        }),
      )
      await openMonitoringView(page)
      await waitVisible(
        page.getByText(messages.monitoringEmpty, { exact: true }),
        'monitoring empty state',
      )
      await waitVisible(
        page.getByText(messages.monitoringChartEmpty, { exact: true }).first(),
        'monitoring chart empty state',
      )
      await assertCount(
        page.getByText(messages.monitoringChartEmpty, { exact: true }),
        messages.monitoringChartTitles.length,
        'monitoring chart empty states',
      )
      await waitVisible(
        page.getByText(messages.monitoringBackgroundEmpty, { exact: true }),
        'monitoring background task empty state',
      )
      await waitVisible(
        page.getByText(messages.monitoringDatabaseOperationsEmpty, {
          exact: true,
        }),
        'monitoring database operations empty state',
      )
      await waitVisible(
        page.getByText(messages.monitoringUnavailable, { exact: true }).first(),
        'monitoring unavailable telemetry state',
      )
      await assertCount(
        page.getByText(messages.monitoringUnavailable, { exact: true }),
        5,
        'monitoring unavailable telemetry states',
      )
      await scenario.screenshot(page, `monitoring-${viewport.label}-empty`)
      await page.unroute(OVERVIEW_ROUTE)
      const restored = page.waitForResponse(isOverviewResponse, { timeout: 5_000 })
      await page
        .getByRole('button', { name: messages.monitoringRefresh, exact: true })
        .click()
      assertEqual((await restored).status(), 200, 'restored overview status')
    },
  )

  await runBackgroundTaskErrorStep(scenario, page)
}
