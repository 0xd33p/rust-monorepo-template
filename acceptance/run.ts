import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { AcceptanceRun, errorMessage } from './assertions'
import {
  acceptancePassword,
  artifactsDir,
  baseUrl,
  relativeArtifact,
  screenshotsDir,
  setSetupToken,
  setupTokenFile,
  tracesDir,
  videosDir,
} from './config'
import { runAdmin } from './admin'
import { runIsolation } from './isolation'
import { runMainJourneys } from './journey'
import { runMonitoring } from './monitoring'
import { runOnboarding } from './onboarding'
import { createStack } from './stack'

async function main(): Promise<void> {
  const run = new AcceptanceRun()
  const resultPath = join(artifactsDir, 'result.json')
  const abortController = new AbortController()
  const stack = createStack()
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
  let shuttingDown = false
  let signalExitCode: number | undefined

  const writeResult = async () => {
    await mkdir(artifactsDir, { recursive: true })
    await writeFile(resultPath, `${JSON.stringify(run.toJson(), null, 2)}\n`)
  }

  const interrupt = async (signal: string, code: number) => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    signalExitCode = code
    run.recordFatal(new Error(`Acceptance interrupted by ${signal}`))
    abortController.abort()
    await Promise.all([
      stack.stop().catch((error) => {
        console.error(`WARN could not stop stack: ${errorMessage(error)}`)
      }),
      writeResult().catch((error) => {
        console.error(`WARN could not write result: ${errorMessage(error)}`)
      }),
    ])
    await browser?.close().catch(() => undefined)
    process.exit(code)
  }
  process.once('SIGINT', () => void interrupt('SIGINT', 130))
  process.once('SIGTERM', () => void interrupt('SIGTERM', 143))

  try {
    prepareArtifacts()
    await stack.start(abortController.signal)
    if (shuttingDown) {
      throw new Error('acceptance interrupted')
    }
    const generatedSetupToken = readFileSync(setupTokenFile, 'utf8').trim()
    if (generatedSetupToken.length < 16) {
      throw new Error('backend did not generate a usable setup token file')
    }
    setSetupToken(generatedSetupToken)
    const executablePath = chromium.executablePath()
    if (!existsSync(executablePath)) {
      throw new Error(
        `Playwright Chromium is not installed at ${executablePath}. Run \`bunx playwright install chromium\`.`,
      )
    }
    browser = await chromium.launch({ headless: process.env.ACCEPTANCE_HEADED !== '1' })
    if (shuttingDown) {
      throw new Error('acceptance interrupted')
    }
    const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    console.log(`Acceptance run ${runId} against ${baseUrl}`)
    console.log(`Password for generated Users: ${acceptancePassword}`)
    await runOnboarding(run, browser, runId, abortController.signal)
    if (shuttingDown) {
      throw new Error('acceptance interrupted')
    }
    await runAdmin(run, browser, runId, abortController.signal)
    if (shuttingDown) {
      throw new Error('acceptance interrupted')
    }
    await runMonitoring(run, browser, runId, abortController.signal)
    if (shuttingDown) {
      throw new Error('acceptance interrupted')
    }
    await runMainJourneys(run, browser, runId, abortController.signal)
    if (shuttingDown) {
      throw new Error('acceptance interrupted')
    }
    await runIsolation(run, browser, runId)
  } catch (error) {
    if (!shuttingDown) {
      run.recordFatal(error)
    }
  } finally {
    await browser?.close().catch((error) => {
      if (!shuttingDown) {
        console.error(`WARN could not close browser: ${errorMessage(error)}`)
      }
    })
    await stack.stop().catch((error) => {
      console.error(`WARN could not stop stack: ${errorMessage(error)}`)
    })
  }

  await writeResult()
  const checks = run.scenarios.flatMap((scenario) => scenario.checks)
  const passedChecks = checks.filter((check) => check.status === 'passed').length
  const passedScenarios = run.scenarios.filter(
    (scenario) => scenario.status === 'passed',
  ).length
  console.log(
    `${run.passed ? 'PASSED' : 'FAILED'}: ${passedScenarios}/${run.scenarios.length} scenarios, ${passedChecks}/${checks.length} checks`,
  )
  console.log(`Result: ${relativeArtifact(resultPath)}`)
  process.exit(signalExitCode ?? (run.passed ? 0 : 1))
}

function prepareArtifacts(): void {
  rmSync(artifactsDir, { recursive: true, force: true })
  for (const directory of [
    screenshotsDir,
    tracesDir,
    videosDir,
    join(artifactsDir, 'logs'),
  ]) {
    mkdirSync(directory, { recursive: true })
  }
}

void main()
