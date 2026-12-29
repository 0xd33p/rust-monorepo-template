import type { Page } from 'playwright'
import type { Scenario } from '../../assertions'
import type { Viewport } from '../../config'

export const resetPassword = 'reset acceptance password 2026'

export interface ResetContext {
  scenario: Scenario
  page: Page
  viewport: Viewport
  email: string
  runId: string
  resetLink: string
  resetRequests: string[]
}
