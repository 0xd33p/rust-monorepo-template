import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applySampleProductChanges } from './apply'
import { assertProductOwnedChanges, parsePorcelain } from './boundary'
import { cleanGitEnv, maxBuffer, run } from './command'
import { prepareSampleCache, readDatabaseUrl } from './database'
import { nextMigrationVersions } from './versions'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url)).replace(
  /\/$/,
  '',
)

const gitEnv = cleanGitEnv()

async function copyRepository(destination: string): Promise<void> {
  const files = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: repoRoot, encoding: 'utf8', env: gitEnv, maxBuffer },
  )
    .split('\0')
    .filter(Boolean)
  for (const file of files) {
    const source = join(repoRoot, file)
    if (!existsSync(source)) {
      continue
    }
    const target = join(destination, file)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(source, target)
  }
}

async function linkNodeModules(source: string, destination: string): Promise<void> {
  await mkdir(destination, { recursive: true })
  for (const entry of await readdir(source)) {
    if (entry === '.tmp') {
      continue
    }
    await symlink(join(source, entry), join(destination, entry))
  }
  await mkdir(join(destination, '.tmp'), { recursive: true })
}

function git(cwd: string, args: string[]): string {
  return run('git', args, cwd, gitEnv)
}

function changedFiles(root: string) {
  return parsePorcelain(
    git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
  )
}

function assertRepoUnchanged(expected: string): void {
  const actual = run(
    'git',
    ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
    repoRoot,
    gitEnv,
  )
  if (actual !== expected) {
    throw new Error('sample product check changed the repository working tree')
  }
}

async function assertCacheRegenerated(root: string): Promise<void> {
  const cacheDir = join(root, 'backend', '.sqlx')
  for (const file of await readdir(cacheDir)) {
    const content = await readFile(join(cacheDir, file), 'utf8')
    if (/\bnotes\b/i.test(content)) {
      throw new Error(`sample product SQLx cache still contains ${file}`)
    }
  }
}

async function main(): Promise<void> {
  const repoStatus = run(
    'git',
    ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
    repoRoot,
    gitEnv,
  )
  const tempRoot = await mkdtemp(join(tmpdir(), 'sample-product-'))
  const cleanUp = () => rmSync(tempRoot, { recursive: true, force: true })
  const onInterrupt = () => {
    cleanUp()
    process.exit(130)
  }
  process.once('SIGINT', onInterrupt)
  process.once('SIGTERM', onInterrupt)
  try {
    await copyRepository(tempRoot)
    git(tempRoot, ['init', '-q'])
    git(tempRoot, ['config', 'user.email', 'sample-product@example.invalid'])
    git(tempRoot, ['config', 'user.name', 'Sample Product'])
    git(tempRoot, ['add', '-A'])
    git(tempRoot, ['commit', '-qm', 'baseline'])

    await linkNodeModules(
      join(repoRoot, 'node_modules'),
      join(tempRoot, 'node_modules'),
    )
    await linkNodeModules(
      join(repoRoot, 'frontend', 'node_modules'),
      join(tempRoot, 'frontend', 'node_modules'),
    )

    const existingMigrations = await readdir(
      join(tempRoot, 'backend', 'migrations'),
    )
    const { templateVersion, removalVersion, featureVersion } =
      nextMigrationVersions(existingMigrations, new Date())
    await applySampleProductChanges(
      tempRoot,
      templateVersion,
      removalVersion,
      featureVersion,
    )

    const changes = changedFiles(tempRoot)
    assertProductOwnedChanges(changes)
    if (
      !changes.some((change) => change.path.startsWith('backend/migrations/'))
    ) {
      throw new Error('sample product did not add product migrations')
    }

    const databaseUrl = readDatabaseUrl(repoRoot)
    const cargoEnv = {
      ...process.env,
      DATABASE_URL: databaseUrl,
      SQLX_OFFLINE: process.env.SQLX_OFFLINE ?? 'true',
      CARGO_TARGET_DIR:
        process.env.CARGO_TARGET_DIR ??
        join(tempRoot, 'backend', 'target'),
    }
    const backendDir = join(tempRoot, 'backend')
    prepareSampleCache(
      backendDir,
      cargoEnv,
      databaseUrl,
      `${Date.now().toString(36)}_${process.pid}`,
    )
    await assertCacheRegenerated(tempRoot)

    run('cargo', ['fmt', '--all', '--', '--check'], backendDir, cargoEnv)
    run(
      'cargo',
      ['clippy', '--all-targets', '--all-features', '--', '-D', 'warnings'],
      backendDir,
      cargoEnv,
    )
    run('cargo', ['test', '--all-features'], backendDir, cargoEnv)

    const frontendDir = join(tempRoot, 'frontend')
    run('bun', ['run', 'lint'], frontendDir)
    run('bun', ['run', 'build'], frontendDir)
    run('bun', ['run', 'test'], tempRoot)

    assertProductOwnedChanges(changedFiles(tempRoot))
    assertRepoUnchanged(repoStatus)
    console.log('Sample product check passed.')
  } finally {
    process.off('SIGINT', onInterrupt)
    process.off('SIGTERM', onInterrupt)
    await rm(tempRoot, { recursive: true, force: true })
  }
}

void main()
