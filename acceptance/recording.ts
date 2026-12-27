import { existsSync } from 'node:fs'
import { mkdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page, Video } from 'playwright'
import { errorMessage, type Scenario } from './assertions'
import { baseUrl, relativeArtifact, tracesDir, videosDir } from './config'

export interface RecordedPage {
  context: BrowserContext
  page: Page
  video: Video | null
  tracePath: string
}

export async function openRecordedPage(
  browser: Browser,
  viewport: { label: string; width: number; height: number },
  scenarioName: string,
): Promise<RecordedPage> {
  const recordVideo = viewport.label === '1440'
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    baseURL: baseUrl,
    ...(recordVideo
      ? {
          recordVideo: {
            dir: join(videosDir, 'raw'),
            size: { width: viewport.width, height: viewport.height },
          },
        }
      : {}),
  })
  const tracePath = join(tracesDir, `${scenarioName}.zip`)
  await mkdir(tracesDir, { recursive: true })
  await context.tracing.start({
    screenshots: true,
    snapshots: true,
    sources: true,
  })
  try {
    const page = await context.newPage()
    return { context, page, video: page.video(), tracePath }
  } catch (error) {
    await context.close()
    throw error
  }
}

export async function closeRecordedPage(
  recorded: RecordedPage,
  scenario: Scenario,
  scenarioName: string,
): Promise<void> {
  await recorded.context
    .tracing.stop({ path: recorded.tracePath })
    .catch((error) => {
      console.error(`    WARN could not save trace: ${errorMessage(error)}`)
    })
  if (existsSync(recorded.tracePath)) {
    scenario.addArtifact(recorded.tracePath)
  }
  await recorded.context.close()
  if (!recorded.video) {
    return
  }
  const savedPath = await recorded.video.path().catch(() => undefined)
  if (!savedPath || !existsSync(savedPath)) {
    return
  }
  await mkdir(videosDir, { recursive: true })
  const finalPath = join(videosDir, `${scenarioName}.webm`)
  await rename(savedPath, finalPath)
  scenario.addArtifact(finalPath)
  console.log(`    video ${relativeArtifact(finalPath)}`)
}
