import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { requireSuccess, type CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import {
  databaseCommandEnv,
  formatDatabaseFailure,
  type ResolvedDatabase,
} from '../sqlx'

export async function assertCleanWorktree(
  root: string,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
): Promise<void> {
  const spec: CommandSpec = {
    name: 'git status',
    command: 'git',
    args: ['status', '--porcelain=v1', '--untracked-files=all', '--no-renames'],
    cwd: root,
  }
  const result = await runCommand(spec)
  requireSuccess(spec, result)
  const lines = result.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
  if (lines.length > 0) {
    throw new Error(
      `Working tree is not clean. Commit, stash, or remove these changes before running bun run init:\n${lines.join('\n')}`,
    )
  }
}

export function assertNotesSamplePresent(root: string): void {
  const notesModule = join(root, 'backend', 'src', 'product', 'notes', 'mod.rs')
  const productModule = join(root, 'backend', 'src', 'product', 'mod.rs')
  const moduleSource = existsSync(productModule)
    ? readFileSync(productModule, 'utf8')
    : ''
  if (!existsSync(notesModule) || !moduleSource.includes('mod notes;')) {
    throw new Error(
      'Notes sample is not present; this product is already initialized or the Notes sample was removed. Restore the Notes sample before running bun run init.',
    )
  }
}

export async function assertDatabaseReachable(
  root: string,
  processEnv: NodeJS.ProcessEnv,
  database: ResolvedDatabase,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
  onCommand?: (spec: CommandSpec) => void,
): Promise<void> {
  const spec: CommandSpec = {
    name: 'database',
    command: 'cargo',
    args: ['sqlx', 'migrate', 'info'],
    cwd: join(root, 'backend'),
    env: databaseCommandEnv(processEnv, database.url),
  }
  onCommand?.(spec)
  const result = await runCommand(spec)
  if (result.status !== 0) {
    throw new Error(
      formatDatabaseFailure(spec, result, {
        task: 'migrate',
        target: database.target,
        rerun: 'bun run init',
      }),
    )
  }
}
