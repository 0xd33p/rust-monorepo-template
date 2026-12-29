import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { conflictResolution } from './boundary'
import { cleanGitEnv, run, runResult } from './command'

const gitEnv = cleanGitEnv()

function git(root: string, args: string[]): string {
  return run('git', args, root, gitEnv)
}

function gitResult(root: string, args: string[]) {
  return runResult('git', args, root, gitEnv)
}

export function unmergedPaths(root: string): string[] {
  const output = git(root, ['ls-files', '-u', '-z'])
  const paths = new Set<string>()
  for (const entry of output.split('\0').filter(Boolean)) {
    const separator = entry.indexOf('\t')
    if (separator !== -1) {
      paths.add(entry.slice(separator + 1))
    }
  }
  return [...paths]
}

function hasOursStage(root: string, path: string): boolean {
  const output = git(root, ['ls-files', '-u', '-z', '--', path])
  for (const entry of output.split('\0').filter(Boolean)) {
    const metadata = entry.slice(0, entry.indexOf('\t')).split(' ')
    if (metadata[2] === '2') {
      return true
    }
  }
  return false
}

function removeConflictPath(root: string, path: string): void {
  rmSync(join(root, path), { recursive: true, force: true })
  const result = gitResult(root, ['rm', '-f', '--ignore-unmatch', '--', path])
  if (result.status !== 0) {
    git(root, ['update-index', '--force-remove', '--', path])
  }
}

function keepProductPath(root: string, path: string): void {
  if (hasOursStage(root, path)) {
    const target = join(root, path)
    mkdirSync(dirname(target), { recursive: true })
    git(root, ['checkout', '--ours', '--', path])
    git(root, ['add', '--', path])
    return
  }
  removeConflictPath(root, path)
}

export function prepareCandidateMerge(root: string, ref: string): void {
  const result = gitResult(root, ['merge', '--no-ff', '--no-commit', ref])
  if (result.status !== 0) {
    const conflicts = unmergedPaths(root)
    if (conflicts.length === 0) {
      throw new Error(
        `git merge ${ref} failed with ${result.status}\n${result.stderr || result.stdout}`,
      )
    }
    const templateConflicts = conflicts.filter(
      (path) => conflictResolution(path) === 'template',
    )
    if (templateConflicts.length > 0) {
      throw new Error(
        `template-owned merge conflict: ${templateConflicts.join(', ')}`,
      )
    }
    for (const path of conflicts) {
      if (conflictResolution(path) === 'generated') {
        removeConflictPath(root, path)
      } else {
        keepProductPath(root, path)
      }
    }
    const remaining = unmergedPaths(root)
    if (remaining.length > 0) {
      throw new Error(`unresolved merge conflicts: ${remaining.join(', ')}`)
    }
  }
  if (!existsSync(join(root, '.git', 'MERGE_HEAD'))) {
    throw new Error(`git merge ${ref} did not prepare a merge commit`)
  }
}

export function commitMerge(root: string): string[] {
  git(root, ['add', '-A'])
  git(root, ['commit', '--no-edit'])
  const parents = git(root, ['show', '-s', '--format=%P', 'HEAD'])
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parents.length !== 2) {
    throw new Error(
      `expected a merge commit with 2 parents, found ${parents.length}`,
    )
  }
  return parents
}
