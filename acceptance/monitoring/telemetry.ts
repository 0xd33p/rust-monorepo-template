import type { Page } from 'playwright'
import {
  assertEqual,
  assertText,
  waitVisible,
  type Scenario,
} from '../assertions'
import { messages, type Viewport } from '../config'
import {
  OVERVIEW_ROUTE,
  createRoleAsAdmin,
  fetchOverviewFromPage,
  isOverviewRequestUrl,
} from './api'
import { errorBackgroundTaskOverviewPayload } from './payloads'

function isOverviewResponse(response: {
  request(): { method(): string }
  url(): string
}): boolean {
  return (
    response.request().method() === 'GET' && isOverviewRequestUrl(response.url())
  )
}

export async function runAuthCounterUpdateStep(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  await scenario.step(
    'updates auth outcome counters after a failed sign-in',
    async () => {
      const before = await fetchOverviewFromPage(page)
      const beforeBody = before.body as {
        auth: { sign_in_failure: number }
      }
      const failedEmail = `missing-monitor-${viewport.label}-${runId}@example.com`
      const status = await page.evaluate(async (email) => {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF': '1',
          },
          body: JSON.stringify({ email, password: 'wrong password 123456' }),
        })
        return response.status
      }, failedEmail)
      assertEqual(status, 401, 'failed sign-in status')
      const refreshed = page.waitForResponse(isOverviewResponse)
      await page
        .getByRole('button', {
          name: messages.monitoringRefresh,
          exact: true,
        })
        .click()
      assertEqual((await refreshed).status(), 200, 'refreshed overview status')
      const after = await fetchOverviewFromPage(page)
      const afterBody = after.body as { auth: { sign_in_failure: number } }
      assertEqual(
        afterBody.auth.sign_in_failure,
        beforeBody.auth.sign_in_failure + 1,
        'sign_in_failure counter increment',
      )
      await assertText(
        page.locator('[data-auth-event="sign_in_failure"] dd'),
        String(afterBody.auth.sign_in_failure),
        'displayed sign_in_failure counter',
      )
      const screenText = await page
        .locator('[data-monitoring-screen]')
        .innerText()
      assertEqual(
        screenText.includes(failedEmail),
        false,
        'failed sign-in email leaked onto monitoring screen',
      )
    },
  )
}

interface DatabaseOperationBody {
  database: {
    operations: Array<{ operation: string; requests: number }>
  }
}

function roleCreateCount(body: unknown): number {
  const operations = (body as DatabaseOperationBody).database.operations
  return (
    operations.find((operation) => operation.operation === 'rbac_role_create')
      ?.requests ?? 0
  )
}

export async function runDatabaseOperationUpdateStep(
  scenario: Scenario,
  page: Page,
  viewport: Viewport,
  runId: string,
): Promise<void> {
  await scenario.step(
    'updates database operation telemetry after a role create',
    async () => {
      const before = await fetchOverviewFromPage(page)
      const beforeCount = roleCreateCount(before.body)
      const roleName = `DB ops role ${viewport.label} ${runId}`
      await createRoleAsAdmin(page, roleName, ['monitoring:read'])
      const refreshed = page.waitForResponse(isOverviewResponse)
      await page
        .getByRole('button', {
          name: messages.monitoringRefresh,
          exact: true,
        })
        .click()
      assertEqual((await refreshed).status(), 200, 'refreshed overview status')
      const after = await fetchOverviewFromPage(page)
      const afterCount = roleCreateCount(after.body)
      assertEqual(
        afterCount,
        beforeCount + 1,
        'rbac_role_create operation request increment',
      )
      await assertText(
        page.locator('[data-database-operation="rbac_role_create"] td').nth(1),
        String(afterCount),
        'displayed rbac_role_create request count',
      )
      const screenText = await page
        .locator('[data-monitoring-screen]')
        .innerText()
      assertEqual(
        screenText.includes(roleName),
        false,
        'created role name leaked onto monitoring screen',
      )
    },
  )
}

export async function runBackgroundTaskErrorStep(
  scenario: Scenario,
  page: Page,
): Promise<void> {
  await scenario.step('shows the background task error state', async () => {
    await page.route(OVERVIEW_ROUTE, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(errorBackgroundTaskOverviewPayload()),
      }),
    )
    const failed = page.waitForResponse(isOverviewResponse)
    await page
      .getByRole('button', { name: messages.monitoringRefresh, exact: true })
      .click()
    assertEqual((await failed).status(), 200, 'error-state overview status')
    const task = page.locator(
      '[data-background-task="session_cleanup"][data-task-status="error"]',
    )
    await waitVisible(
      task.getByText(messages.monitoringBackgroundError, { exact: true }),
      'background task error badge',
    )
    await waitVisible(
      task.getByText('2', { exact: true }),
      'background task consecutive failure count',
    )
    await page.unroute(OVERVIEW_ROUTE)
    const restored = page.waitForResponse(isOverviewResponse)
    await page
      .getByRole('button', { name: messages.monitoringRefresh, exact: true })
      .click()
    assertEqual((await restored).status(), 200, 'restored overview status')
  })
}
