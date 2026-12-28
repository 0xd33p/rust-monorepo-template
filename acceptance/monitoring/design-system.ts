import type { Page } from 'playwright'
import { assertEqual, waitVisible } from '../assertions'
import { messages } from '../config'
import { assertDesignButton } from '../ui'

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
    await assertDesignButton(button, `monitoring window ${label} button`, 'sm')
  }
  await assertDesignButton(
    page.getByRole('button', { name: messages.monitoringPause, exact: true }),
    'monitoring pause button',
  )
  await assertDesignButton(
    page.getByRole('button', { name: messages.monitoringRefresh, exact: true }),
    'monitoring refresh button',
  )
}

export async function assertMonitoringResumeDesignSystem(
  page: Page,
): Promise<void> {
  await assertDesignButton(
    page.getByRole('button', { name: messages.monitoringResume, exact: true }),
    'monitoring resume button',
  )
}

export async function clickMonitoringRetry(page: Page): Promise<void> {
  const retry = page.getByRole('button', {
    name: messages.monitoringRetry,
    exact: true,
  })
  await assertDesignButton(retry, 'monitoring retry button')
  await retry.click()
}
