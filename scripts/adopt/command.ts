import { describeFailure, type CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { parseAdoptProductUrl, resolveTemplateUrl } from './flags'
import { gitSpec } from './git'
import {
  parseRemoteTags,
  selectLatestRelease,
  type RemoteTag,
} from './release-tags'
import { normalizeRemoteUrl, sameRemoteUrl } from './remotes'

export interface AdoptOptions {
  root: string
  argv: string[]
  processEnv?: NodeJS.ProcessEnv
  templateUrl?: string
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  onStep?: (spec: CommandSpec) => void
}

export interface AdoptResult {
  productUrl: string
  templateUrl: string
  tag: string
}

type CommandRunner = (spec: CommandSpec) => Promise<CommandResult>

async function assertCleanWorktree(
  root: string,
  runCommand: CommandRunner,
): Promise<void> {
  const spec = gitSpec(root, 'check working tree', [
    'status',
    '--porcelain=v1',
    '--untracked-files=all',
    '--no-renames',
  ])
  const result = await runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      `Could not read working tree status: ${describeFailure(spec, result)}`,
    )
  }
  const lines = result.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
  if (lines.length > 0) {
    throw new Error(
      `Working tree is not clean. Commit, stash, or remove these changes before running bun run adopt:\n${lines.join('\n')}`,
    )
  }
}

async function listRemotes(
  root: string,
  runCommand: CommandRunner,
): Promise<string[]> {
  const spec = gitSpec(root, 'list remotes', ['remote'])
  const result = await runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      `Could not list Git remotes: ${describeFailure(spec, result)}`,
    )
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '')
}

async function readRemoteUrl(
  root: string,
  remote: string,
  runCommand: CommandRunner,
): Promise<string> {
  const spec = gitSpec(root, `read ${remote} remote URL`, [
    'remote',
    'get-url',
    remote,
  ])
  const result = await runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      `Could not read the "${remote}" remote URL: ${describeFailure(spec, result)}`,
    )
  }
  return result.stdout.trim()
}

async function latestReleaseTag(
  root: string,
  templateUrl: string,
  runCommand: CommandRunner,
): Promise<RemoteTag> {
  const spec = gitSpec(root, 'list Template tags', [
    'ls-remote',
    '--tags',
    'origin',
  ])
  const result = await runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      `Could not read release tags from the Template origin ${templateUrl}: ${describeFailure(spec, result)}`,
    )
  }
  const tag = selectLatestRelease(parseRemoteTags(result.stdout))
  if (!tag) {
    throw new Error(
      `No release tag matching vX.Y.Z is reachable from the Template origin ${templateUrl}. Publish a Template release before running bun run adopt.`,
    )
  }
  return tag
}

async function validatePreconditions(
  options: AdoptOptions,
  productUrl: string,
  templateUrl: string,
): Promise<void> {
  if (sameRemoteUrl(productUrl, templateUrl)) {
    throw new Error(
      `Product repository URL ${productUrl} must not point to the Template origin ${templateUrl}.`,
    )
  }
  await assertCleanWorktree(options.root, options.runCommand)
  const remotes = await listRemotes(options.root, options.runCommand)
  if (remotes.includes('template')) {
    throw new Error(
      'Remote "template" already exists; this repository is already adopted. Refusing to change remotes.',
    )
  }
  if (!remotes.includes('origin')) {
    throw new Error(
      'Remote "origin" is missing. Run bun run adopt from a clean clone of the Template repository whose origin is the Template.',
    )
  }
  const originUrl = await readRemoteUrl(
    options.root,
    'origin',
    options.runCommand,
  )
  if (!sameRemoteUrl(originUrl, templateUrl)) {
    throw new Error(
      `Remote "origin" points to ${originUrl}, not the Template repository ${templateUrl}. This repository is already adopted or was not cloned from the Template; refusing to change remotes.`,
    )
  }
}

async function runStep(
  options: AdoptOptions,
  spec: CommandSpec,
): Promise<void> {
  options.onStep?.(spec)
  const result = await options.runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      `Adopt step "${spec.name}" failed: ${describeFailure(spec, result)}`,
    )
  }
}

export async function runAdopt(options: AdoptOptions): Promise<AdoptResult> {
  const productUrl = parseAdoptProductUrl(options.argv)
  const templateUrl = resolveTemplateUrl(
    options.processEnv ?? {},
    options.templateUrl,
  )
  await validatePreconditions(options, productUrl, templateUrl)
  const release = await latestReleaseTag(
    options.root,
    templateUrl,
    options.runCommand,
  )
  const tag = release.name

  const localTag = await options.runCommand(
    gitSpec(options.root, 'check local release tag', [
      'rev-parse',
      '--verify',
      '--quiet',
      `refs/tags/${tag}^{commit}`,
    ]),
  )
  if (localTag.status !== 0 || localTag.stdout.trim() !== release.commit) {
    await runStep(
      options,
      gitSpec(options.root, 'fetch Template tags', [
        'fetch',
        '--force',
        'origin',
        '--tags',
      ]),
    )
  }

  const steps: CommandSpec[] = [
    gitSpec(options.root, 'rename Template remote', [
      'remote',
      'rename',
      'origin',
      'template',
    ]),
    gitSpec(options.root, 'make template remote fetch-only', [
      'remote',
      'set-url',
      '--push',
      'template',
      'DISABLED',
    ]),
    gitSpec(options.root, 'add product remote origin', [
      'remote',
      'add',
      'origin',
      productUrl,
    ]),
    gitSpec(options.root, `create main at ${tag}`, [
      'checkout',
      '-B',
      'main',
      tag,
    ]),
    gitSpec(options.root, 'push main to product origin', [
      'push',
      '-u',
      'origin',
      'main',
    ]),
  ]
  for (const spec of steps) {
    await runStep(options, spec)
  }
  return { productUrl, templateUrl, tag }
}
