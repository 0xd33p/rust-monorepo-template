import type { Page } from 'playwright'
import type { Scenario } from '../../assertions'
import { acceptancePassword, type Viewport } from '../../config'

export const oldPassword = acceptancePassword
export const newPassword = 'changed acceptance password 2026'
export const anotherPassword = 'another changed password 2026'
export const wrongCurrentPassword = 'wrong current password 2026'

export interface ChangeContext {
  scenario: Scenario
  page: Page
  viewport: Viewport
  email: string
  runId: string
  requests: string[]
}
