import { existsSync } from 'node:fs'
import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  addSecondsToStamp,
  nextMigrationVersions,
} from '../../scripts/product/migrations'
import { assertProductOwnedChanges } from './boundary'
import { cleanGitEnv, run } from './command'
import type { ReleaseTag } from './versions'
import {
  changedFiles,
  clearDirectory,
  copyWorkingTree,
} from './workspace'

const gitEnv = cleanGitEnv()

function git(cwd: string, args: string[]): string {
  return run('git', args, cwd, gitEnv)
}

const projectsTableSql = `create table projects (
    id uuid primary key default gen_random_uuid(),
    name text not null
);
`

async function applyReleasedSampleProduct(
  productRoot: string,
  tag: ReleaseTag,
  sourceMigrations: string[],
  scriptPath: string,
): Promise<void> {
  const tagMigrations = await readdir(
    join(productRoot, 'backend', 'migrations'),
  )
  const { templateVersion, removalVersion, featureVersion } =
    nextMigrationVersions(tagMigrations, new Date(), sourceMigrations)
  const applyPath = join(
    productRoot,
    'acceptance',
    'sample-product',
    'apply.ts',
  )
  if (!existsSync(applyPath)) {
    throw new Error(
      `release tag ${tag.name} does not provide the sample product generator`,
    )
  }
  await writeFile(
    scriptPath,
    `import { pathToFileURL } from 'node:url'

const [root, modulePath, templateVersion, removalVersion, featureVersion] =
  process.argv.slice(2)
const generator = await import(pathToFileURL(modulePath).href)
await generator.applySampleProductChanges(
  root,
  templateVersion,
  removalVersion,
  featureVersion,
)
`,
  )
  run(
    'bun',
    [
      'run',
      scriptPath,
      productRoot,
      applyPath,
      templateVersion,
      removalVersion,
      featureVersion,
    ],
    productRoot,
  )
  await writeFile(
    join(
      productRoot,
      'backend',
      'migrations',
      `${addSecondsToStamp(featureVersion, 1)}_create_projects.sql`,
    ),
    projectsTableSql,
  )
}

async function createCandidateSnapshot(
  productRoot: string,
  sourceRoot: string,
): Promise<void> {
  git(productRoot, ['checkout', '-q', '-b', 'candidate', 'source-head'])
  await clearDirectory(productRoot)
  await copyWorkingTree(sourceRoot, productRoot)
  git(productRoot, ['add', '-A'])
  git(productRoot, ['commit', '--allow-empty', '-qm', '✨ Snapshot candidate'])
}

export async function createProductFromRelease(
  productRoot: string,
  repoRoot: string,
  tag: ReleaseTag,
  scriptPath: string,
): Promise<void> {
  git(productRoot, ['init', '-q', '-b', 'main'])
  git(productRoot, ['config', 'user.email', 'sample-product@example.invalid'])
  git(productRoot, ['config', 'user.name', 'Sample Product'])
  git(productRoot, [
    'fetch',
    '-q',
    '--no-tags',
    repoRoot,
    `refs/tags/${tag.name}:refs/tags/${tag.name}`,
  ])
  git(productRoot, [
    'fetch',
    '-q',
    '--no-tags',
    repoRoot,
    'HEAD:refs/heads/source-head',
  ])
  git(productRoot, ['checkout', '-q', '-B', 'main', tag.name])
  const sourceMigrations = await readdir(
    join(repoRoot, 'backend', 'migrations'),
  )
  await applyReleasedSampleProduct(
    productRoot,
    tag,
    sourceMigrations,
    scriptPath,
  )
  assertProductOwnedChanges(changedFiles(productRoot))
  git(productRoot, ['add', '-A'])
  git(productRoot, ['commit', '-qm', '✨ Add sample product'])
  await createCandidateSnapshot(productRoot, repoRoot)
  git(productRoot, ['checkout', '-q', 'main'])
}
