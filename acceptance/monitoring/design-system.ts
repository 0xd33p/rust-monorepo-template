import type { Page } from 'playwright'
import {
  assertCount,
  assertEqual,
  waitVisible,
} from '../assertions'
import { messages } from '../config'
import { assertShadcnButton } from '../ui'

const WINDOW_LABELS = [
  messages.monitoringWindow5m,
  messages.monitoringWindow15m,
  messages.monitoringWindow1h,
] as const

export async function assertWindowPressed(
  page: Page,
  activeLabel: string,
): Promise<void> {
  for (const label of WINDOW_LABELS) {
    const button = page.getByRole('button', { name: label, exact: true })
    await waitVisible(button, `window option ${label}`)
    assertEqual(
      await button.getAttribute('aria-pressed'),
      label === activeLabel ? 'true' : 'false',
      `window option ${label} pressed`,
    )
  }
}

export async function assertMonitoringControlsDesignSystem(
  page: Page,
): Promise<void> {
  const group = page.getByRole('group', {
    name: messages.monitoringWindowGroup,
  })
  await waitVisible(group, 'monitoring window selector group')
  await assertWindowPressed(page, messages.monitoringWindow5m)
  for (const label of WINDOW_LABELS) {
    const button = group.getByRole('button', { name: label, exact: true })
    await assertShadcnButton(button, `monitoring window ${label} button`, 'sm')
  }
  await assertShadcnButton(
    page.getByRole('button', { name: messages.monitoringPause, exact: true }),
    'monitoring pause button',
  )
  await assertShadcnButton(
    page.getByRole('button', { name: messages.monitoringRefresh, exact: true }),
    'monitoring refresh button',
  )
}

export async function assertMonitoringResumeDesignSystem(
  page: Page,
): Promise<void> {
  await assertShadcnButton(
    page.getByRole('button', { name: messages.monitoringResume, exact: true }),
    'monitoring resume button',
  )
}

export async function assertMonitoringChartsDesignSystem(
  page: Page,
): Promise<void> {
  const cards = page.locator('[data-chart-card]')
  await assertCount(
    cards,
    messages.monitoringChartTitles.length,
    'shadcn chart card count',
  )
  const lineCounts: Record<string, number> = {
    traffic: 1,
    latency: 3,
    cpu: 1,
    memory: 1,
    pool: 1,
  }
  for (const [id, expectedLines] of Object.entries(lineCounts)) {
    const card = page.locator(`[data-chart-card="${id}"]`)
    await waitVisible(card.locator('[data-slot="chart"]'), `chart ${id}`)
    const lines = card.locator('.recharts-line-curve')
    await lines.first().waitFor({ state: 'attached' })
    assertEqual(
      await lines.count(),
      expectedLines,
      `${id} recharts line count`,
    )
    const path = await lines.first().getAttribute('d')
    assertEqual(
      typeof path === 'string' && path.length > 0,
      true,
      `${id} recharts line path`,
    )
    assertEqual(
      await card.locator('.recharts-surface').count(),
      1,
      `${id} recharts surface`,
    )
  }
}

export async function clickMonitoringRetry(page: Page): Promise<void> {
  const retry = page.getByRole('button', {
    name: messages.monitoringRetry,
    exact: true,
  })
  await assertShadcnButton(retry, 'monitoring retry button')
  await retry.click()
}
