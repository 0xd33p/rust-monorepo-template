import { expect, test } from 'bun:test'
import { join } from 'node:path'
import { runCommand } from '../command-runner'
import { commandLine } from '../command-specs'
import { runAdopt } from './command'
import {
  createAdoptFixture,
  git,
  gitResult,
  removeFixture,
  type AdoptTagSpec,
} from './test-support'

const releaseTags: AdoptTagSpec[] = [
  { name: 'v0.1.0', commit: 'first' },
  { name: 'v0.2.0', commit: 'head' },
  { name: 'v0.10.0', commit: 'second', annotated: true },
  { name: 'nightly', commit: 'head' },
  { name: 'v0.11.0-rc.1', commit: 'head' },
  { name: 'release-2026', commit: 'head' },
]

test('adopt sets up a shared-history product from the latest release tag', async () => {
  const fixture = await createAdoptFixture({ tags: releaseTags })
  try {
    const steps: string[] = []
    const result = await runAdopt({
      root: fixture.work,
      argv: [fixture.productBare],
      templateUrl: fixture.templateBare,
      runCommand,
      onStep: (spec) => steps.push(commandLine(spec)),
    })

    expect(result).toEqual({
      productUrl: fixture.productBare,
      templateUrl: fixture.templateBare,
      tag: 'v0.10.0',
    })
    expect(steps).toEqual([
      'git remote rename origin template',
      'git remote set-url --push template DISABLED',
      `git remote add origin ${fixture.productBare}`,
      'git checkout -B main v0.10.0',
      'git push -u origin main',
    ])
    expect(git(fixture.work, ['remote', 'get-url', 'template'])).toBe(
      fixture.templateBare,
    )
    expect(
      git(fixture.work, ['remote', 'get-url', '--push', 'template']),
    ).toBe('DISABLED')
    expect(git(fixture.work, ['remote', 'get-url', 'origin'])).toBe(
      fixture.productBare,
    )
    expect(
      git(fixture.work, ['remote', 'get-url', '--push', 'origin']),
    ).toBe(fixture.productBare)
    expect(git(fixture.work, ['branch', '--show-current'])).toBe('main')
    expect(git(fixture.work, ['rev-parse', 'HEAD'])).toBe(fixture.commits.second)
    expect(git(fixture.work, ['rev-parse', 'v0.10.0^{commit}'])).toBe(
      fixture.commits.second,
    )
    expect(
      git(fixture.work, [
        'rev-parse',
        '--abbrev-ref',
        '--symbolic-full-name',
        '@{upstream}',
      ]),
    ).toBe('origin/main')
    expect(git(fixture.work, ['status', '--porcelain'])).toBe('')
    expect(
      git(fixture.work, [
        'ls-remote',
        fixture.productBare,
        'refs/heads/main',
      ]).split(/\s+/)[0],
    ).toBe(fixture.commits.second)
    expect(git(fixture.templateBare, ['rev-parse', 'refs/heads/main'])).toBe(
      fixture.commits.head,
    )
    expect(
      gitResult(fixture.work, ['fetch', 'template', '--tags']).status,
    ).toBe(0)
    expect(
      gitResult(fixture.work, [
        'push',
        'template',
        'HEAD:refs/heads/blocked',
      ]).status,
    ).not.toBe(0)
  } finally {
    await removeFixture(fixture)
  }
})

test('adopt fetches release tags that exist only on the Template origin', async () => {
  const fixture = await createAdoptFixture({
    tags: releaseTags,
    cloneArgs: ['--no-tags'],
  })
  try {
    expect(
      gitResult(fixture.work, [
        'rev-parse',
        '--verify',
        '--quiet',
        'refs/tags/v0.10.0',
      ]).status,
    ).not.toBe(0)
    const steps: string[] = []
    const result = await runAdopt({
      root: fixture.work,
      argv: [fixture.productBare],
      templateUrl: fixture.templateBare,
      runCommand,
      onStep: (spec) => steps.push(commandLine(spec)),
    })
    expect(result.tag).toBe('v0.10.0')
    expect(steps).toEqual([
      'git fetch --force origin --tags',
      'git remote rename origin template',
      'git remote set-url --push template DISABLED',
      `git remote add origin ${fixture.productBare}`,
      'git checkout -B main v0.10.0',
      'git push -u origin main',
    ])
    expect(git(fixture.work, ['rev-parse', 'HEAD'])).toBe(fixture.commits.second)
    expect(
      git(fixture.work, [
        'ls-remote',
        fixture.productBare,
        'refs/heads/main',
      ]).split(/\s+/)[0],
    ).toBe(fixture.commits.second)
  } finally {
    await removeFixture(fixture)
  }
})

test('adopt refreshes a stale local release tag to the Template origin commit', async () => {
  const fixture = await createAdoptFixture({ tags: releaseTags })
  try {
    git(fixture.work, ['tag', '-d', 'v0.10.0'])
    git(fixture.work, ['tag', 'v0.10.0', fixture.commits.head])
    expect(git(fixture.work, ['rev-parse', 'v0.10.0^{commit}'])).toBe(
      fixture.commits.head,
    )
    const steps: string[] = []
    await runAdopt({
      root: fixture.work,
      argv: [fixture.productBare],
      templateUrl: fixture.templateBare,
      runCommand,
      onStep: (spec) => steps.push(commandLine(spec)),
    })
    expect(steps[0]).toBe('git fetch --force origin --tags')
    expect(git(fixture.work, ['rev-parse', 'HEAD'])).toBe(fixture.commits.second)
    expect(git(fixture.work, ['rev-parse', 'v0.10.0^{commit}'])).toBe(
      fixture.commits.second,
    )
  } finally {
    await removeFixture(fixture)
  }
})

test('adopt reports the failing step and never succeeds when a step fails', async () => {
  const fixture = await createAdoptFixture({ tags: releaseTags })
  try {
    const missingProduct = join(fixture.root, 'missing-product.git')
    let message = ''
    try {
      await runAdopt({
        root: fixture.work,
        argv: [missingProduct],
        templateUrl: fixture.templateBare,
        runCommand,
      })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('Adopt step "push main to product origin" failed')
    expect(message).toContain('git push -u origin main')
    expect(message).toContain(missingProduct)
  } finally {
    await removeFixture(fixture)
  }
})
