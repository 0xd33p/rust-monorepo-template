import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { runCommand } from '../command-runner'
import { commandLine } from '../command-specs'
import { runAdopt } from './command'
import {
  createAdoptFixture,
  git,
  gitState,
  removeFixture,
  type AdoptFixture,
  type AdoptTagSpec,
} from './test-support'

interface RefusalCase {
  argv?: (fixture: AdoptFixture) => string[]
  tags?: AdoptTagSpec[]
  prepare?: (fixture: AdoptFixture) => Promise<void>
}

async function expectRefusal(
  options: RefusalCase,
  expected: string[],
): Promise<string> {
  const fixture = await createAdoptFixture({ tags: options.tags })
  try {
    if (options.prepare) {
      await options.prepare(fixture)
    }
    const before = gitState(fixture)
    const steps: string[] = []
    let message = ''
    try {
      await runAdopt({
        root: fixture.work,
        argv: options.argv ? options.argv(fixture) : [fixture.productBare],
        templateUrl: fixture.templateBare,
        runCommand,
        onStep: (spec) => steps.push(commandLine(spec)),
      })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toBeTruthy()
    for (const text of expected) {
      expect(message).toContain(text)
    }
    expect(steps).toEqual([])
    expect(gitState(fixture)).toEqual(before)
    return message
  } finally {
    await removeFixture(fixture)
  }
}

test('adopt refuses missing, blank, and extra product URL arguments', async () => {
  await expectRefusal({ argv: () => [] }, [
    'Missing product repository URL',
    'Usage: bun run adopt <product-repository-url>',
  ])
  await expectRefusal({ argv: () => ['   '] }, [
    'Product repository URL must not be empty',
    'Usage: bun run adopt <product-repository-url>',
  ])
  await expectRefusal(
    { argv: (fixture) => [fixture.productBare, fixture.templateBare] },
    [
      'Expected exactly one product repository URL',
      'Usage: bun run adopt <product-repository-url>',
    ],
  )
})

test('adopt refuses a product URL identical to the Template origin', async () => {
  await expectRefusal({ argv: (fixture) => [fixture.templateBare] }, [
    'must not point to the Template origin',
    'Product repository URL',
  ])
  await expectRefusal({ argv: (fixture) => [`${fixture.templateBare}/`] }, [
    'must not point to the Template origin',
  ])
})

test('adopt refuses a dirty worktree and names the dirty paths', async () => {
  await expectRefusal(
    {
      prepare: async (fixture) => {
        await writeFile(join(fixture.work, 'second.txt'), 'staged change\n')
        git(fixture.work, ['add', 'second.txt'])
        await writeFile(join(fixture.work, 'third.txt'), 'unstaged change\n')
        await writeFile(join(fixture.work, 'scratch.txt'), 'untracked\n')
      },
    },
    [
      'Working tree is not clean',
      'second.txt',
      'third.txt',
      'scratch.txt',
      'bun run adopt',
    ],
  )
})

test('adopt refuses a missing origin or a non-Template origin', async () => {
  await expectRefusal(
    {
      prepare: async (fixture) => {
        git(fixture.work, ['remote', 'remove', 'origin'])
      },
    },
    ['Remote "origin" is missing', 'Template'],
  )
  await expectRefusal(
    {
      prepare: async (fixture) => {
        git(fixture.work, ['remote', 'set-url', 'origin', fixture.productBare])
      },
    },
    ['not the Template repository', 'already adopted', 'refusing'],
  )
})

test('adopt refuses an already adopted repository with a template remote', async () => {
  await expectRefusal(
    {
      prepare: async (fixture) => {
        git(fixture.work, ['remote', 'add', 'template', fixture.templateBare])
      },
    },
    ['Remote "template" already exists', 'already adopted', 'Refusing'],
  )
})

test('adopt refuses a Template origin without a release tag', async () => {
  await expectRefusal({ tags: [] }, [
    'No release tag',
    'vX.Y.Z',
    'Template origin',
    'bun run adopt',
  ])
  await expectRefusal(
    {
      tags: [
        { name: 'nightly', commit: 'head' },
        { name: 'v1.2', commit: 'head' },
        { name: 'v1.2.3-rc.1', commit: 'head' },
        { name: 'release-2026', commit: 'head' },
      ],
    },
    ['No release tag', 'vX.Y.Z', 'Template origin'],
  )
})
