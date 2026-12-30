import { existsSync } from 'node:fs'
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'bun:test'
import { cleanGitEnv, run } from './command'
import { writeFrontendProduct } from './frontend'
import { commitMerge, prepareCandidateMerge } from './git-merge'
import { runStep } from './steps'
import { applyCandidateMigrationsToExistingDatabase } from './upgrade'
import {
  nextMigrationVersions,
  selectPreviousReleaseTag,
} from './versions'

const gitEnv = cleanGitEnv()

function git(cwd: string, args: string[]): string {
  return run('git', args, cwd, gitEnv)
}

async function initRepo(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'sample-product-merge-'))
  git(dir, ['init', '-q', '-b', 'main'])
  git(dir, ['config', 'user.email', 'merge@example.invalid'])
  git(dir, ['config', 'user.name', 'Merge Test'])
  return dir
}

async function write(root: string, path: string, content: string) {
  const target = join(root, path)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, content)
}

function commitAll(root: string, message: string): void {
  git(root, ['add', '-A'])
  git(root, ['commit', '-qm', message])
}

test('previous release tag selection ignores non-semver tags and the clean head tag', () => {
  const tags = [
    { name: 'v0.1.0', commit: 'tag-1' },
    { name: 'v0.2.0', commit: 'tag-2' },
    { name: 'v0.10.0', commit: 'tag-10' },
    { name: 'v0.3.0-rc.1', commit: 'tag-rc' },
    { name: 'latest', commit: 'tag-latest' },
  ]

  expect(selectPreviousReleaseTag(tags, 'head', false)?.name).toBe('v0.10.0')
  expect(selectPreviousReleaseTag(tags, 'tag-10', false)?.name).toBe('v0.2.0')
  expect(selectPreviousReleaseTag(tags, 'tag-10', true)?.name).toBe('v0.10.0')
  expect(
    selectPreviousReleaseTag([{ name: 'v0.1.0', commit: 'head' }], 'head', false),
  ).toBeUndefined()
})

test('product migration versions stay ahead of reserved candidate migrations', () => {
  const versions = nextMigrationVersions(
    ['20260101000000_template.sql'],
    new Date('2026-01-01T00:00:00Z'),
    ['20260102000000_late_template.sql'],
  )

  expect(versions.templateVersion).toBe('20260101000000')
  expect(versions.removalVersion > '20260102000000').toBe(true)
  expect(versions.featureVersion > versions.removalVersion).toBe(true)
})

test('candidate sample product frontend applies the shadcn and route-label contract', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sample-product-frontend-'))
  try {
    await write(
      dir,
      'frontend/src/product/ProjectsPage.tsx',
      "import { Button } from '@0xd33p/ui'\n",
    )
    await write(
      dir,
      'frontend/src/product/index.ts',
      "routes: [{ path: '/projects', component: ProjectsPage }],\n",
    )
    await writeFrontendProduct(dir)
    const page = await readFile(
      join(dir, 'frontend/src/product/ProjectsPage.tsx'),
      'utf8',
    )
    expect(page).toContain("from '@/components/ui/button'")
    expect(page).not.toContain('@0xd33p/ui')
    const index = await readFile(
      join(dir, 'frontend/src/product/index.ts'),
      'utf8',
    )
    expect(index).toContain(
      "routes: [{ path: '/projects', label: 'Dự án', component: ProjectsPage }]",
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('failing candidate migration reports the failing upgrade step', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sample-product-migration-'))
  try {
    const bin = join(dir, 'bin')
    const backend = join(dir, 'backend')
    await mkdir(bin, { recursive: true })
    await mkdir(backend, { recursive: true })
    const cargo = join(bin, 'cargo')
    await writeFile(
      cargo,
      '#!/bin/sh\necho "incompatible product migration" >&2\nexit 1\n',
    )
    await chmod(cargo, 0o755)

    await expect(
      applyCandidateMigrationsToExistingDatabase(
        backend,
        {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ''}`,
        },
        'postgres://starter:starter@127.0.0.1:5432/unused',
      ),
    ).rejects.toThrow(
      /Sample product check failed at step "apply candidate migrations to existing database":[\s\S]*incompatible product migration/,
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('merge rejects conflicts in template-owned files', async () => {
  const dir = await initRepo()
  try {
    await write(dir, 'template.txt', 'base\n')
    await write(dir, 'frontend/src/product/index.ts', 'base\n')
    commitAll(dir, 'base')

    git(dir, ['checkout', '-qb', 'candidate'])
    await write(dir, 'template.txt', 'candidate\n')
    commitAll(dir, 'candidate')

    git(dir, ['checkout', '-q', 'main'])
    await write(dir, 'template.txt', 'product\n')
    await write(dir, 'frontend/src/product/index.ts', 'product\n')
    commitAll(dir, 'product')

    await expect(
      runStep('merge candidate release', () =>
        prepareCandidateMerge(dir, 'candidate'),
      ),
    ).rejects.toThrow(
      'Sample product check failed at step "merge candidate release": template-owned merge conflict: template.txt',
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('merge keeps product files, drops generated cache conflicts, and commits a merge', async () => {
  const dir = await initRepo()
  try {
    await write(dir, 'template.txt', 'base\n')
    await write(dir, 'frontend/src/product/index.ts', 'base\n')
    await write(dir, 'backend/.sqlx/query-a.json', 'base\n')
    commitAll(dir, 'base')

    git(dir, ['checkout', '-qb', 'candidate'])
    await write(dir, 'template.txt', 'candidate\n')
    await write(dir, 'frontend/src/product/index.ts', 'candidate\n')
    await write(dir, 'backend/.sqlx/query-a.json', 'candidate\n')
    await write(dir, 'backend/.sqlx/query-b.json', 'candidate\n')
    commitAll(dir, 'candidate')

    git(dir, ['checkout', '-q', 'main'])
    await write(dir, 'frontend/src/product/index.ts', 'product\n')
    await write(dir, 'backend/.sqlx/query-a.json', 'product\n')
    await write(dir, 'backend/.sqlx/query-c.json', 'product\n')
    commitAll(dir, 'product')

    await runStep('merge candidate release', () =>
      prepareCandidateMerge(dir, 'candidate'),
    )
    expect(await readFile(join(dir, 'frontend/src/product/index.ts'), 'utf8')).toBe(
      'product\n',
    )
    expect(existsSync(join(dir, 'backend/.sqlx/query-a.json'))).toBe(false)

    await write(dir, 'backend/.sqlx/query-a.json', 'regenerated\n')
    const parents = await runStep('commit candidate merge', () =>
      commitMerge(dir),
    )
    expect(parents).toHaveLength(2)
    expect(git(dir, ['show', '-s', '--format=%s', 'HEAD'])).toContain('Merge')
    expect(await readFile(join(dir, 'backend/.sqlx/query-a.json'), 'utf8')).toBe(
      'regenerated\n',
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
