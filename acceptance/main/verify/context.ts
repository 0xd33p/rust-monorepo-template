import type { Browser, Page } from 'playwright'
import type { Scenario } from '../../assertions'
import type { Viewport } from '../../config'

export interface VerifyContext {
  scenario: Scenario
  browser: Browser
  page: Page
  viewport: Viewport
  email: string
  runId: string
  verifyRequests: string[]
  verificationLink: string
}
