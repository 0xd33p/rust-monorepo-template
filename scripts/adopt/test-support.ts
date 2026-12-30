import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface AdoptTagSpec {
  name: string
  commit?: 'first' | 'second' | 'head'
  annotated?: boolean
}

export interface AdoptFixtureOptions {
  tags?: AdoptTagSpec[]
  cloneArgs?: string[]
}

export interface AdoptFixture {
  root: string
  work: string
  templateBare: string
  productBare: string
  commits: { first: string; second: string; head: string }
}

export interface GitResult {
  status: number | null
  stdout: string
  stderr: string
}

export function gitResult(cwd: string, args: string[]): GitResult {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })
  if (result.error) {
    throw result.error
  }
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

export function git(cwd: string, args: string[]): string {
  const result = gitResult(cwd, args)
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(' ')} failed in ${cwd}\n${result.stderr || result.stdout}`,
    )
  }
  return result.stdout.trim()
}

function configureIdentity(root: string): void {
  git(root, ['config', 'user.email', 'adopt-test@example.invalid'])
  git(root, ['config', 'user.name', 'Adopt Test'])
  git(root, ['config', 'commit.gpgsign', 'false'])
}

async function commitFile(
  root: string,
  path: string,
  content: string,
  message: string,
): Promise<string> {
  await writeFile(join(root, path), content)
  git(root, ['add', '-A'])
  git(root, ['commit', '-qm', message])
  return git(root, ['rev-parse', 'HEAD'])
}

export async function createAdoptFixture(
  options: AdoptFixtureOptions = {},
): Promise<AdoptFixture> {
  const root = await mkdtemp(join(tmpdir(), 'adopt-test-'))
  const source = join(root, 'template-source')
  const templateBare = join(root, 'template.git')
  const productBare = join(root, 'product.git')
  const work = join(root, 'product-work')
  await mkdir(source, { recursive: true })
  git(source, ['init', '-q', '-b', 'main'])
  configureIdentity(source)
  const first = await commitFile(source, 'README.md', 'template\n', 'first')
  const second = await commitFile(
    source,
    'second.txt',
    'second\n',
    'second',
  )
  const head = await commitFile(source, 'third.txt', 'third\n', 'third')
  const commitMap = { first, second, head }
  const tags = options.tags ?? [{ name: 'v1.0.0', commit: 'head' as const }]
  for (const tag of tags) {
    const target = commitMap[tag.commit ?? 'head']
    if (tag.annotated) {
      git(source, ['tag', '-a', tag.name, '-m', tag.name, target])
    } else {
      git(source, ['tag', tag.name, target])
    }
  }
  git(root, ['init', '-q', '--bare', '-b', 'main', templateBare])
  git(source, ['push', '-q', templateBare, 'main', '--tags'])
  git(root, ['init', '-q', '--bare', '-b', 'main', productBare])
  git(root, [
    'clone',
    '-q',
    ...(options.cloneArgs ?? []),
    templateBare,
    work,
  ])
  configureIdentity(work)
  return {
    root,
    work,
    templateBare,
    productBare,
    commits: { first, second, head },
  }
}

export function gitState(fixture: AdoptFixture): Record<string, string> {
  return {
    config: readFileSync(join(fixture.work, '.git', 'config'), 'utf8'),
    remotes: git(fixture.work, ['remote', '-v']),
    refs: git(fixture.work, [
      'for-each-ref',
      '--format=%(refname) %(objectname)',
    ]),
    head: git(fixture.work, ['rev-parse', 'HEAD']),
    branch: git(fixture.work, ['branch', '--show-current']),
    status: git(fixture.work, [
      'status',
      '--porcelain=v1',
      '--untracked-files=all',
      '--no-renames',
    ]),
    product: git(fixture.work, ['ls-remote', fixture.productBare]),
  }
}

export async function removeFixture(fixture: AdoptFixture): Promise<void> {
  await rm(fixture.root, { recursive: true, force: true })
}
