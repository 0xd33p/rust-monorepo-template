import type { Page } from 'playwright'
import {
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
  type BrowserApiResult,
} from './api'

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
      for (const label of messages.monitoringKpiLabels) {
        await waitVisible(page.getByText(label, { exact: true }), `KPI ${label}`)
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
}

function assertOverviewContract(
  response: BrowserApiResult,
  viewport: Viewport,
): void {
  const body = response.body as Record<string, unknown>
  assertEqual(typeof body.collected_at, 'string', 'collected_at field')
  const service = body.service as Record<string, unknown>
  assertEqual(service.status, 'ok', 'service status field')
  assertEqual(service.version, '0.1.0', 'service version field')
  assertEqual(typeof service.uptime_seconds, 'number', 'uptime field')
  assertEqual(service.database_ready, true, 'database_ready field')
  const http = body.http as Record<string, unknown>
  assertEqual(typeof http.request_rate, 'number', 'request_rate field')
  const latency = http.latency_ms as Record<string, unknown>
  for (const field of ['p50', 'p95', 'p99']) {
    assertEqual(typeof latency[field], 'number', `latency ${field} field`)
  }
  assertEqual(typeof http.rate_5xx, 'number', 'rate_5xx field')
  assertEqual(
    typeof http.in_flight_requests,
    'number',
    'in_flight_requests field',
  )
  assertEqual(typeof http.count_429, 'number', 'count_429 field')
  const endpoints = body.endpoints as Array<Record<string, unknown>>
  assertEqual(Array.isArray(endpoints), true, 'endpoints array')
  const notesEndpoint = endpoints.find(
    (endpoint) =>
      endpoint.method === 'POST' && endpoint.route === '/api/notes',
  )
  assertEqual(
    notesEndpoint !== undefined,
    true,
    `POST /api/notes endpoint at ${viewport.label}px`,
  )
  for (const field of [
    'requests',
    'p95_latency_ms',
    'rate_5xx',
    'count_429',
  ]) {
    assertEqual(
      typeof notesEndpoint?.[field],
      'number',
      `endpoint ${field} field`,
    )
  }
  assertEqual(
    endpoints.some((endpoint) =>
      String(endpoint.route).includes('/api/monitoring'),
    ),
    false,
    'monitoring overview route excluded from endpoints',
  )
}
