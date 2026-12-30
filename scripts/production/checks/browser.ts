import { existsSync } from 'node:fs'
import { chromium, type Browser } from 'playwright'
import type { RegisterCleanup } from '../types'
import { isExpectedConsoleError } from './browser-rules'

export interface BrowserVerificationOptions {
  registerCleanup?: RegisterCleanup
}

export function assertPlaywrightChromiumInstalled(): void {
  const executablePath = chromium.executablePath()
  if (!existsSync(executablePath)) {
    throw new Error(
      `Playwright Chromium is not installed at ${executablePath}. Run \`bunx playwright install chromium\`.`,
    )
  }
}

export async function verifyProductionSpaInBrowser(
  origin: string,
  options: BrowserVerificationOptions = {},
): Promise<string> {
  assertPlaywrightChromiumInstalled()
  let browser: Browser | undefined
  let closing: Promise<void> | null = null
  const closeBrowser = (): Promise<void> => {
    closing ??= (async () => {
      const current = browser
      browser = undefined
      if (current) {
        await current.close().catch(() => undefined)
      }
    })()
    return closing
  }
  let unregister: () => void = () => undefined
  try {
    browser = await chromium.launch({ headless: true })
    unregister = options.registerCleanup?.(closeBrowser) ?? (() => undefined)
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 1440, height: 900 },
    })
    await context.addInitScript(() => {
      const violations: string[] = []
      Object.assign(globalThis, { __productionCspViolations: violations })
      document.addEventListener('securitypolicyviolation', (event) => {
        violations.push(`${event.violatedDirective} ${event.blockedURI}`)
      })
    })
    const page = await context.newPage()
    const errors: string[] = []
    page.on('pageerror', (error) => {
      errors.push(`page error: ${error.message}`)
    })
    page.on('console', (message) => {
      if (message.type() !== 'error') {
        return
      }
      const text = message.text()
      if (!isExpectedConsoleError(text, message.location().url)) {
        errors.push(`console error: ${text}`)
      }
    })

    const initialResponse = await page.goto(`${origin}/`, {
      waitUntil: 'networkidle',
      timeout: 30_000,
    })
    if (!initialResponse || initialResponse.status() !== 200) {
      throw new Error(
        `expected HTTP 200 for ${origin}/, got ${initialResponse?.status() ?? 'no response'}`,
      )
    }
    await page.waitForURL(
      (url) => url.pathname === '/setup' || url.pathname === '/login',
      { timeout: 15_000 },
    )
    const heading = page.getByRole('heading', { level: 1 }).first()
    await heading.waitFor({ state: 'visible', timeout: 15_000 })
    const headingText = ((await heading.textContent()) ?? '').trim()
    if (!/Thiết lập|Đăng nhập/.test(headingText)) {
      throw new Error(
        `expected a Vietnamese setup or sign-in heading, got "${headingText}"`,
      )
    }
    const initialPath = new URL(page.url()).pathname
    const readPageState = () =>
      page.evaluate(() => {
        const descriptor = Object.getOwnPropertyDescriptor(
          globalThis,
          '__productionCspViolations',
        )
        const violations = descriptor?.value
        return {
          stylesheets: document.styleSheets.length,
          rootChildren: document.getElementById('root')?.children.length ?? 0,
          cspViolations: Array.isArray(violations)
            ? violations.map((entry) => String(entry))
            : [],
        }
      })
    const cspViolations: string[] = []
    const initialPageState = await readPageState()
    cspViolations.push(...initialPageState.cspViolations)
    if (initialPageState.stylesheets < 1) {
      throw new Error('expected at least one loaded stylesheet')
    }
    if (initialPageState.rootChildren < 1) {
      throw new Error('expected the SPA to render into #root')
    }
    if (cspViolations.length > 0) {
      throw new Error(
        `CSP violations: ${cspViolations.join('; ')}`,
      )
    }

    const deepLinkResponse = await page.goto(`${origin}/notes`, {
      waitUntil: 'networkidle',
      timeout: 30_000,
    })
    if (!deepLinkResponse || deepLinkResponse.status() !== 200) {
      throw new Error(
        `expected HTTP 200 for ${origin}/notes, got ${deepLinkResponse?.status() ?? 'no response'}`,
      )
    }
    await page.waitForURL(
      (url) => url.pathname === '/setup' || url.pathname === '/login',
      { timeout: 15_000 },
    )
    await page
      .getByRole('heading', { level: 1 })
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 })
    cspViolations.push(...(await readPageState()).cspViolations)
    await page.reload({ waitUntil: 'networkidle', timeout: 30_000 })
    await page.waitForURL(
      (url) => url.pathname === '/setup' || url.pathname === '/login',
      { timeout: 15_000 },
    )
    await page
      .getByRole('heading', { level: 1 })
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 })
    const finalPageState = await readPageState()
    cspViolations.push(...finalPageState.cspViolations)
    const deepLinkPath = new URL(page.url()).pathname
    if (cspViolations.length > 0) {
      errors.push(`CSP violation: ${cspViolations.join('; ')}`)
    }
    if (errors.length > 0) {
      throw new Error(`Browser errors: ${errors.slice(0, 5).join('; ')}`)
    }
    return `loaded ${initialPath} "${headingText}" (${initialPageState.stylesheets} stylesheets), deep link /notes -> ${deepLinkPath}, 0 console/CSP errors`
  } finally {
    unregister()
    await closeBrowser()
  }
}
