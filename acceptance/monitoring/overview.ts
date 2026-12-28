import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  assertText,
  waitVisible,
  type Scenario,
} from '../assertions'
import { messages, type Viewport } from '../config'
import { createNoteAsAdmin, isOverviewRequestUrl } from './api'
import { runOverviewPrivacyStep } from './privacy'
import {
  runAuthCounterUpdateStep,
  runDatabaseOperationUpdateStep,
} from './telemetry'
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
    'opens Giám sát inside the admin area and renders the overview',
    async () => {
      const created = await createNoteAsAdmin(page, secretTitle, secretBody)
      noteId = created.id
      await waitVisible(
        page.getByRole('link', {
          name: messages.adminNavRoles,
          exact: true,
        }),
        'roles nav for admin',
      )
      await waitVisible(
        page.getByRole('link', {
          name: messages.adminNavUsers,
          exact: true,
        }),
        'users nav for admin',
      )
      await waitVisible(
        page.getByRole('link', { name: messages.monitoringNav, exact: true }),
        'monitoring nav for admin',
      )
      const responsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          isOverviewRequestUrl(response.url()),
      )
      await page
        .getByRole('link', { name: messages.monitoringNav, exact: true })
        .click()
      const response = await responsePromise
      assertEqual(response.status(), 200, 'overview response status')
      await page.waitForURL('**/admin/monitoring')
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
        page.getByRole('heading', {
          name: messages.monitoringAlertsHeading,
          exact: true,
        }),
        'monitoring alerts heading',
      )
      await waitVisible(
        page.locator('.monitoring-alerts[data-alert-state]'),
        'monitoring alert panel',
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
          name: messages.monitoringAuthHeading,
          exact: true,
        }),
        messages.monitoringAuthHeading,
        'monitoring auth heading',
      )
      for (const label of messages.monitoringAuthLabels) {
        await waitVisible(
          page.getByText(label, { exact: true }),
          `auth event ${label}`,
        )
      }
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringBackgroundHeading,
          exact: true,
        }),
        messages.monitoringBackgroundHeading,
        'monitoring background heading',
      )
      const cleanupTask = page.locator(
        '[data-background-task="session_cleanup"]',
      )
      await waitVisible(cleanupTask, 'session cleanup task card')
      await waitVisible(
        cleanupTask.getByText(messages.monitoringSessionCleanupLabel, {
          exact: true,
        }),
        'session cleanup task label',
      )
      await waitVisible(
        cleanupTask.getByText(messages.monitoringBackgroundPending, {
          exact: true,
        }),
        'session cleanup pending status',
      )
      for (const label of [
        messages.monitoringTaskLastSuccessLabel,
        messages.monitoringTaskDurationLabel,
        messages.monitoringTaskFailuresLabel,
      ]) {
        await waitVisible(
          cleanupTask.getByText(label, { exact: true }),
          `session cleanup field ${label}`,
        )
      }
      await assertText(
        page.getByRole('heading', {
          name: messages.monitoringDatabaseOperationsHeading,
          exact: true,
        }),
        messages.monitoringDatabaseOperationsHeading,
        'monitoring database operations heading',
      )
      await waitVisible(
        page.locator('[data-database-operation="notes_create"]'),
        'database operations table row',
      )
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

  await runOverviewPrivacyStep(
    scenario,
    page,
    viewport,
    adminEmail,
    secretTitle,
    secretBody,
    noteId,
  )
  await runAuthCounterUpdateStep(scenario, page, viewport, runId)
  await runDatabaseOperationUpdateStep(scenario, page, viewport, runId)
  await runWindowSwitching(scenario, page)
}
