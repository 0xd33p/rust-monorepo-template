import { requireSuccess, type CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { isMigrationPath } from '../product/migrations'
import { isGeneratedPath, isProductOwnedPath } from '../product/paths'
import type { ProductSpec } from '../product/spec'

export interface ChangedFile {
  status: string
  path: string
}

export interface InitResult {
  spec: ProductSpec
  changedFiles: ChangedFile[]
}

export function parseStatus(output: string): ChangedFile[] {
  return output
    .split('\0')
    .filter(Boolean)
    .map((entry) => ({
      status: entry.slice(0, 2),
      path: entry.slice(3),
    }))
    .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
}

export async function listChangedFiles(
  root: string,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
): Promise<ChangedFile[]> {
  const spec: CommandSpec = {
    name: 'git status',
    command: 'git',
    args: [
      'status',
      '--porcelain=v1',
      '--untracked-files=all',
      '--no-renames',
      '-z',
    ],
    cwd: root,
  }
  const result = await runCommand(spec)
  requireSuccess(spec, result)
  return parseStatus(result.stdout)
}

function isNewMigration(change: ChangedFile): boolean {
  return (
    isMigrationPath(change.path) &&
    (change.status === '??' || change.status.startsWith('A'))
  )
}

export function assertInitChanges(changes: ChangedFile[]): void {
  const violations: string[] = []
  for (const change of changes) {
    if (change.path.startsWith('backend/migrations/')) {
      if (!isNewMigration(change)) {
        violations.push(
          `${change.status.trim()} ${change.path} (published migrations are append-only)`,
        )
      }
      continue
    }
    if (isProductOwnedPath(change.path) || isGeneratedPath(change.path)) {
      continue
    }
    violations.push(`${change.status.trim()} ${change.path}`)
  }
  if (violations.length > 0) {
    throw new Error(
      `bun run init changed template-owned files:\n${violations.join('\n')}`,
    )
  }
}

export function formatInitOutput(result: InitResult): string {
  const lines = [
    `Initialized product "${result.spec.name}" at ${result.spec.routePath}.`,
    '',
    'Changed product-owned and new files (left uncommitted for review):',
    ...result.changedFiles.map(
      (change) => `  ${change.status.trim() || '??'} ${change.path}`,
    ),
    '',
    'Next steps: review the changed files, then run bun run dev.',
  ]
  return lines.join('\n')
}
