import { rmSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanGitEnv, run } from './command'
import { readDatabaseUrl } from './database'
import { runFreshSampleProduct } from './fresh'
import { runCleanups } from './interrupts'
import { runStep } from './steps'
import { runUpgradeSampleProduct } from './upgrade'
import {
  parseReleaseTag,
  selectPreviousReleaseTag,
  type ReleaseTag,
} from './versions'
import { assertRepoUnchanged, gitStatus } from './workspace'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url)).replace(
  /\/$/,
  '',
)
const gitEnv = cleanGitEnv()

function tagNames(args: string[]): string[] {
  return run('git', ['tag', ...args], repoRoot, gitEnv)
    .split('\n')
    .map((name) => name.trim())
    .filter(Boolean)
}

function resolvePreviousReleaseTag(
  repoStatus: string,
): ReleaseTag | undefined {
  const reachableNames = tagNames(['--merged', 'HEAD'])
  const allNames = tagNames(['--list'])
  const tags = reachableNames.map((name) => ({
    name,
    commit: run('git', ['rev-list', '-n', '1', name], repoRoot, gitEnv).trim(),
  }))
  const head = run('git', ['rev-parse', 'HEAD'], repoRoot, gitEnv).trim()
  const selected = selectPreviousReleaseTag(
    tags,
    head,
    repoStatus.length > 0,
  )
  if (selected) {
    return selected
  }
  const reachableSet = new Set(reachableNames)
  const unreachable = allNames.filter(
    (name) => parseReleaseTag(name) !== null && !reachableSet.has(name),
  )
  if (unreachable.length > 0) {
    throw new Error(
      `release tags are not reachable from HEAD: ${unreachable.join(', ')}; fetch full history and tags`,
    )
  }
  return undefined
}

async function main(): Promise<void> {
  const repoStatus = gitStatus(repoRoot)
  const tempRoot = await mkdtemp(join(tmpdir(), 'sample-product-'))
  let stopping = false
  const onInterrupt = () => {
    if (stopping) {
      return
    }
    stopping = true
    void runCleanups().finally(() => {
      rmSync(tempRoot, { recursive: true, force: true })
      process.exit(130)
    })
  }
  process.once('SIGINT', onInterrupt)
  process.once('SIGTERM', onInterrupt)
  try {
    const databaseUrl = readDatabaseUrl(repoRoot)
    const cargoEnv = {
      ...process.env,
      DATABASE_URL: databaseUrl,
      SQLX_OFFLINE: process.env.SQLX_OFFLINE ?? 'true',
    }
    const sharedTarget = cargoEnv.CARGO_TARGET_DIR
    const freshRoot = join(tempRoot, 'fresh')
    await mkdir(freshRoot, { recursive: true })
    await runStep('fresh sample product check', () =>
      runFreshSampleProduct({
        root: freshRoot,
        repoRoot,
        databaseUrl,
        cargoEnv: {
          ...cargoEnv,
          CARGO_TARGET_DIR: sharedTarget ?? join(tempRoot, 'target'),
        },
      }),
    )

    const tag = await runStep('resolve previous release tag', () =>
      resolvePreviousReleaseTag(repoStatus),
    )
    if (tag) {
      console.log(`Checking sample product upgrade from ${tag.name}...`)
      const upgradeRoot = join(tempRoot, 'upgrade')
      await mkdir(upgradeRoot, { recursive: true })
      await runStep('upgrade sample product check', () =>
        runUpgradeSampleProduct({
          root: upgradeRoot,
          repoRoot,
          tag,
          databaseUrl,
          cargoEnv: {
            ...cargoEnv,
            CARGO_TARGET_DIR: sharedTarget ?? join(tempRoot, 'target'),
          },
        }),
      )
    } else {
      console.log('No previous release tag; skipping upgrade check.')
    }

    assertRepoUnchanged(repoRoot, repoStatus)
    console.log('Sample product check passed.')
  } finally {
    process.off('SIGINT', onInterrupt)
    process.off('SIGTERM', onInterrupt)
    await rm(tempRoot, { recursive: true, force: true })
  }
}

void main()
