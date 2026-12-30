import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { applySampleProductChanges } from './apply'
import { assertProductOwnedChanges } from './boundary'
import { cleanGitEnv, run } from './command'
import {
  assertSqlxCacheHasNoNotes,
  prepareSampleCache,
} from './database'
import { nextMigrationVersions } from '../../scripts/product/migrations'
import { runStep } from './steps'
import {
  changedFiles,
  copyWorkingTree,
  linkNodeModules,
} from './workspace'

const gitEnv = cleanGitEnv()

function git(cwd: string, args: string[]): string {
  return run('git', args, cwd, gitEnv)
}

export interface FreshCheckOptions {
  root: string
  repoRoot: string
  databaseUrl: string
  cargoEnv: NodeJS.ProcessEnv
}

export async function runFreshSampleProduct({
  root,
  repoRoot,
  databaseUrl,
  cargoEnv,
}: FreshCheckOptions): Promise<void> {
  await runStep('copy candidate repository', async () => {
    await copyWorkingTree(repoRoot, root)
    git(root, ['init', '-q'])
    git(root, ['config', 'user.email', 'sample-product@example.invalid'])
    git(root, ['config', 'user.name', 'Sample Product'])
    git(root, ['add', '-A'])
    git(root, ['commit', '-qm', 'baseline'])
    await linkNodeModules(
      join(repoRoot, 'node_modules'),
      join(root, 'node_modules'),
    )
    await linkNodeModules(
      join(repoRoot, 'frontend', 'node_modules'),
      join(root, 'frontend', 'node_modules'),
    )
  })

  await runStep('apply sample product changes', async () => {
    const existingMigrations = await readdir(
      join(root, 'backend', 'migrations'),
    )
    const { templateVersion, removalVersion, featureVersion } =
      nextMigrationVersions(existingMigrations, new Date())
    await applySampleProductChanges(
      root,
      templateVersion,
      removalVersion,
      featureVersion,
    )

    const changes = changedFiles(root)
    assertProductOwnedChanges(changes)
    if (
      !changes.some((change) => change.path.startsWith('backend/migrations/'))
    ) {
      throw new Error('sample product did not add product migrations')
    }
  })

  const backendDir = join(root, 'backend')
  await runStep('regenerate SQLx offline cache', async () => {
    prepareSampleCache(
      backendDir,
      cargoEnv,
      databaseUrl,
      `${Date.now().toString(36)}_${process.pid}`,
    )
    await assertSqlxCacheHasNoNotes(root)
  })

  await runStep('run backend checks', () => {
    run('cargo', ['fmt', '--all', '--', '--check'], backendDir, cargoEnv)
    run(
      'cargo',
      ['clippy', '--all-targets', '--all-features', '--', '-D', 'warnings'],
      backendDir,
      cargoEnv,
    )
    run('cargo', ['test', '--all-features'], backendDir, cargoEnv)
  })

  const frontendDir = join(root, 'frontend')
  await runStep('run frontend checks', () => {
    run('bun', ['run', 'lint'], frontendDir)
    run('bun', ['run', 'build'], frontendDir)
  })

  await runStep('run root checks', () => {
    run('bun', ['run', 'test'], root)
  })

  await runStep('verify product-owned changes', () => {
    assertProductOwnedChanges(changedFiles(root))
  })
}
