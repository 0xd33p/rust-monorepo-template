import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, rm, symlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parsePorcelain, type ChangedFile } from './boundary'
import { cleanGitEnv, maxBuffer, run } from './command'

const gitEnv = cleanGitEnv()

export function workingFiles(repoRoot: string): string[] {
  return execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: repoRoot, encoding: 'utf8', env: gitEnv, maxBuffer },
  )
    .split('\0')
    .filter(Boolean)
}

export async function copyWorkingTree(
  sourceRoot: string,
  destination: string,
): Promise<void> {
  for (const file of workingFiles(sourceRoot)) {
    const source = join(sourceRoot, file)
    if (!existsSync(source)) {
      continue
    }
    const target = join(destination, file)
    await mkdir(dirname(target), { recursive: true })
    await copyFile(source, target)
  }
}

export async function clearDirectory(root: string): Promise<void> {
  for (const entry of await readdir(root)) {
    if (entry === '.git') {
      continue
    }
    await rm(join(root, entry), { recursive: true, force: true })
  }
}

export async function linkNodeModules(
  source: string,
  destination: string,
): Promise<void> {
  await mkdir(destination, { recursive: true })
  for (const entry of await readdir(source)) {
    if (entry === '.tmp') {
      continue
    }
    await symlink(join(source, entry), join(destination, entry))
  }
  await mkdir(join(destination, '.tmp'), { recursive: true })
}

export function gitStatus(repoRoot: string): string {
  return run(
    'git',
    ['status', '--porcelain=v1', '-z', '--untracked-files=all'],
    repoRoot,
    gitEnv,
  )
}

export function changedFiles(root: string): ChangedFile[] {
  return parsePorcelain(gitStatus(root))
}

export function assertRepoUnchanged(repoRoot: string, expected: string): void {
  if (gitStatus(repoRoot) !== expected) {
    throw new Error('sample product check changed the repository working tree')
  }
}
