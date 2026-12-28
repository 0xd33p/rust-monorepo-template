import type { Locator, Page } from 'playwright'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { screenshotsDir, relativeArtifact, baseUrl } from './config'

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function waitVisible(
  locator: Locator,
  label: string,
  timeout = 15_000,
): Promise<void> {
  try {
    await locator.first().waitFor({ state: 'visible', timeout })
  } catch (error) {
    throw new Error(`${label} did not become visible: ${errorMessage(error)}`)
  }
}

export async function waitDetached(
  locator: Locator,
  label: string,
  timeout = 15_000,
): Promise<void> {
  try {
    await locator.first().waitFor({ state: 'detached', timeout })
  } catch (error) {
    throw new Error(`${label} was not removed: ${errorMessage(error)}`)
  }
}

export function assertEqual<T>(
  actual: T,
  expected: T,
  label: string,
): void {
  if (actual !== expected) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    )
  }
}

export async function assertText(
  locator: Locator,
  expected: string,
  label: string,
): Promise<void> {
  await waitVisible(locator, label)
  const actual = (await locator.first().textContent())?.trim()
  assertEqual(actual, expected, label)
}

export async function assertCount(
  locator: Locator,
  expected: number,
  label: string,
): Promise<void> {
  const actual = await locator.count()
  assertEqual(actual, expected, label)
}

export async function assertInputValue(
  locator: Locator,
  expected: string,
  label: string,
): Promise<void> {
  const actual = await locator.inputValue()
  assertEqual(actual, expected, label)
}

export async function assertFontSize(
  locator: Locator,
  expected: string,
  label: string,
): Promise<void> {
  await waitVisible(locator, label)
  const actual = await locator
    .first()
    .evaluate((element) => getComputedStyle(element).fontSize)
  assertEqual(actual, expected, label)
}

export async function assertFontWeight(
  locator: Locator,
  expected: string,
  label: string,
): Promise<void> {
  await waitVisible(locator, label)
  const actual = await locator
    .first()
    .evaluate((element) => getComputedStyle(element).fontWeight)
  assertEqual(actual, expected, label)
}

export function assertPath(page: Page, expected: string, label: string): void {
  assertEqual(new URL(page.url()).pathname, expected, label)
}

export interface Scenario {
  step: (name: string, action: () => Promise<void>) => Promise<void>
  screenshot: (page: Page, name: string) => Promise<string>
  addArtifact: (path: string) => void
}

export interface CheckResult {
  name: string
  status: 'passed' | 'failed'
  error?: string
}

export interface ScenarioResult {
  name: string
  status: 'passed' | 'failed'
  error?: string
  checks: CheckResult[]
  artifacts: string[]
  durationMs: number
}

export class AcceptanceRun {
  readonly scenarios: ScenarioResult[] = []
  readonly fatalErrors: string[] = []
  readonly artifacts = new Set<string>()
  private readonly startedAt = new Date().toISOString()

  async runScenario(
    name: string,
    action: (scenario: Scenario) => Promise<void>,
  ): Promise<ScenarioResult> {
    const started = Date.now()
    const checks: CheckResult[] = []
    const scenarioArtifacts: string[] = []
    const recordArtifact = (path: string) => {
      const relative = relativeArtifact(path)
      scenarioArtifacts.push(relative)
      this.artifacts.add(relative)
    }
    const scenario: Scenario = {
      step: async (stepName, stepAction) => {
        try {
          await stepAction()
          checks.push({ name: stepName, status: 'passed' })
          console.log(`    PASS ${stepName}`)
        } catch (error) {
          const message = errorMessage(error)
          checks.push({ name: stepName, status: 'failed', error: message })
          console.log(`    FAIL ${stepName}: ${message}`)
          throw error
        }
      },
      screenshot: async (page, screenshotName) => {
        await mkdir(screenshotsDir, { recursive: true })
        const path = join(screenshotsDir, `${screenshotName}.png`)
        await page.screenshot({ path, fullPage: true })
        recordArtifact(path)
        return path
      },
      addArtifact: recordArtifact,
    }

    console.log(`SCENARIO ${name}`)
    let status: 'passed' | 'failed' = 'passed'
    let scenarioError: string | undefined
    try {
      await action(scenario)
    } catch (error) {
      status = 'failed'
      scenarioError = errorMessage(error)
    }

    const result: ScenarioResult = {
      name,
      status,
      ...(scenarioError ? { error: scenarioError } : {}),
      checks,
      artifacts: scenarioArtifacts,
      durationMs: Date.now() - started,
    }
    this.scenarios.push(result)
    return result
  }

  recordFatal(error: unknown): void {
    const message = errorMessage(error)
    this.fatalErrors.push(message)
    console.error(`FATAL ${message}`)
  }

  get passed(): boolean {
    return (
      this.fatalErrors.length === 0 &&
      this.scenarios.length > 0 &&
      this.scenarios.every((scenario) => scenario.status === 'passed')
    )
  }

  toJson() {
    return {
      status: this.passed ? 'passed' : 'failed',
      startedAt: this.startedAt,
      finishedAt: new Date().toISOString(),
      baseUrl,
      scenarios: this.scenarios,
      fatalErrors: this.fatalErrors,
      artifacts: [...this.artifacts].sort(),
    }
  }
}
