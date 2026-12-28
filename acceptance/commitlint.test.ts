import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from './config'
import { cleanGitEnv } from './sample-product/command'

const commitlintBinary = join(repoRoot, 'node_modules', '.bin', 'commitlint')
const commitlintConfig = join(repoRoot, 'commitlint.config.ts')
const gitEnv = cleanGitEnv()

function commitlint(args: string[], cwd = repoRoot) {
  return spawnSync(commitlintBinary, ['--config', commitlintConfig, ...args], {
    cwd,
    env: gitEnv,
    encoding: 'utf8',
  })
}

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd, env: gitEnv, encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(' ')} failed in ${cwd}\n${result.stderr || result.stdout}`,
    )
  }
  return result.stdout.trim()
}

test('commitlint accepts the default merge message for a template tag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'commitlint-merge-'))
  try {
    const message = join(dir, 'COMMIT_EDITMSG')
    await writeFile(message, "Merge tag 'v0.1.0' into product\n")
    expect(commitlint(['--edit', message]).status).toBe(0)

    await writeFile(message, 'Update dependencies\n')
    expect(commitlint(['--edit', message]).status).toBe(1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('commitlint range accepts a merge of a template tag', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'commitlint-range-'))
  try {
    git(dir, ['init', '-q', '-b', 'main'])
    git(dir, ['config', 'user.email', 'commitlint@example.invalid'])
    git(dir, ['config', 'user.name', 'Commitlint Test'])
    await writeFile(join(dir, 'base.txt'), 'base\n')
    git(dir, ['add', 'base.txt'])
    git(dir, ['commit', '-qm', '✨ Add baseline'])

    git(dir, ['checkout', '-qb', 'product'])
    await writeFile(join(dir, 'product.txt'), 'product\n')
    git(dir, ['add', 'product.txt'])
    git(dir, ['commit', '-qm', '✨ Add product feature'])
    const productHead = git(dir, ['rev-parse', 'HEAD'])

    git(dir, ['checkout', '-q', 'main'])
    await writeFile(join(dir, 'template.txt'), 'template\n')
    git(dir, ['add', 'template.txt'])
    git(dir, ['commit', '-qm', '✨ Add template feature'])
    git(dir, ['tag', '-a', 'v0.2.0', '-m', 'v0.2.0'])

    git(dir, ['checkout', '-q', 'product'])
    git(dir, ['merge', '--no-edit', 'v0.2.0'])
    const mergeHead = git(dir, ['rev-parse', 'HEAD'])
    expect(git(dir, ['rev-list', `${productHead}..${mergeHead}`])).toContain(
      mergeHead,
    )

    const result = commitlint(['--from', productHead, '--to', mergeHead], dir)
    expect(result.status).toBe(0)

    git(dir, ['commit', '--amend', '-qm', 'Update template release'])
    const invalidMergeHead = git(dir, ['rev-parse', 'HEAD'])
    expect(
      commitlint(['--from', productHead, '--to', invalidMergeHead], dir)
        .status,
    ).toBe(1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
