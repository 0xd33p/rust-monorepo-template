import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { buildBackend, startBackend } from './backend-process'
import { run } from './command'
import {
  assertSqlxCacheHasNoNotes,
  createSampleDatabase,
  dropSampleDatabase,
  migrateSampleDatabase,
  regenerateSampleCache,
  sampleDatabaseUrl,
} from './database'
import {
  seedExistingProductData,
  verifyExistingProductData,
  type ExistingProductData,
} from './existing-data'
import { commitMerge, prepareCandidateMerge } from './git-merge'
import { writeProductFrontend } from '../../scripts/product/frontend'
import { registerCleanup } from './interrupts'
import { createProductFromRelease } from './released-product'
import { sampleProductSpec } from './spec'
import { runStep } from './steps'
import type { ReleaseTag } from './versions'
import { linkNodeModules } from './workspace'

export interface UpgradeCheckOptions {
  root: string
  repoRoot: string
  tag: ReleaseTag
  databaseUrl: string
  cargoEnv: NodeJS.ProcessEnv
}

export function applyCandidateMigrationsToExistingDatabase(
  backendDir: string,
  env: NodeJS.ProcessEnv,
  databaseUrl: string,
): Promise<void> {
  return runStep('apply candidate migrations to existing database', () => {
    migrateSampleDatabase(backendDir, env, databaseUrl)
  })
}

export async function runUpgradeSampleProduct({
  root,
  repoRoot,
  tag,
  databaseUrl,
  cargoEnv,
}: UpgradeCheckOptions): Promise<void> {
  const productRoot = join(root, 'product')
  const productBackend = join(productRoot, 'backend')
  const stableBackend = join(repoRoot, 'backend')
  const scriptPath = join(root, 'apply-released-product.ts')
  const upgradeDatabaseUrl = sampleDatabaseUrl(
    databaseUrl,
    `upgrade_${Date.now().toString(36)}_${process.pid}`,
  )
  await mkdir(productRoot, { recursive: true })

  await runStep('create sample product from previous release tag', () =>
    createProductFromRelease(productRoot, repoRoot, tag, scriptPath),
  )

  let databaseCreated = false
  let unregisterDatabaseCleanup: (() => void) | undefined
  try {
    const existingData: ExistingProductData = await runStep(
      'migrate previous product database',
      async () => {
        createSampleDatabase(productBackend, cargoEnv, upgradeDatabaseUrl)
        databaseCreated = true
        unregisterDatabaseCleanup = registerCleanup(() =>
          dropSampleDatabase(stableBackend, cargoEnv, upgradeDatabaseUrl),
        )
        migrateSampleDatabase(productBackend, cargoEnv, upgradeDatabaseUrl)
        return seedExistingProductData(upgradeDatabaseUrl)
      },
    )

    await runStep('merge candidate release', () => {
      prepareCandidateMerge(productRoot, 'candidate')
    })

    await runStep('apply candidate sample product frontend', () =>
      writeProductFrontend(productRoot, sampleProductSpec),
    )

    await applyCandidateMigrationsToExistingDatabase(
      productBackend,
      cargoEnv,
      upgradeDatabaseUrl,
    )

    await runStep('verify existing product data after migration', () =>
      verifyExistingProductData(upgradeDatabaseUrl, existingData),
    )

    await runStep('regenerate SQLx offline cache', async () => {
      regenerateSampleCache(productBackend, cargoEnv, upgradeDatabaseUrl)
      await assertSqlxCacheHasNoNotes(productRoot)
    })

    await runStep('commit candidate merge', () => {
      commitMerge(productRoot)
    })

    await runStep('link dependencies for sample product checks', async () => {
      await linkNodeModules(
        join(repoRoot, 'node_modules'),
        join(productRoot, 'node_modules'),
      )
      await linkNodeModules(
        join(repoRoot, 'frontend', 'node_modules'),
        join(productRoot, 'frontend', 'node_modules'),
      )
    })

    const binaryPath = await runStep('build upgraded backend', () =>
      buildBackend(productBackend, cargoEnv),
    )

    await runStep('start upgraded backend against existing database', async () => {
      const backend = await startBackend(
        binaryPath,
        productBackend,
        cargoEnv,
        upgradeDatabaseUrl,
      )
      const unregisterBackendCleanup = registerCleanup(() => backend.stop())
      try {
        await verifyExistingProductData(upgradeDatabaseUrl, existingData)
      } finally {
        unregisterBackendCleanup()
        await backend.stop()
      }
    })

    await runStep('run upgraded backend checks', () => {
      run('cargo', ['fmt', '--all', '--', '--check'], productBackend, cargoEnv)
      run(
        'cargo',
        [
          'clippy',
          '--all-targets',
          '--all-features',
          '--',
          '-D',
          'warnings',
        ],
        productBackend,
        cargoEnv,
      )
      run('cargo', ['test', '--all-features'], productBackend, cargoEnv)
    })

    const productFrontend = join(productRoot, 'frontend')
    await runStep('run upgraded frontend checks', () => {
      run('bun', ['run', 'lint'], productFrontend)
      run('bun', ['run', 'build'], productFrontend)
    })

    await runStep('run upgraded root checks', () => {
      run('bun', ['run', 'test'], productRoot)
    })
  } finally {
    unregisterDatabaseCleanup?.()
    if (databaseCreated) {
      try {
        dropSampleDatabase(stableBackend, cargoEnv, upgradeDatabaseUrl)
      } catch (error) {
        console.error(
          `WARN could not drop upgrade database: ${error instanceof Error ? error.message : error}`,
        )
      }
    }
  }
}
