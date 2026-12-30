import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { requireSuccess, type CommandResult } from '../command-runner'
import type { CommandSpec } from '../command-specs'
import { applyProductChanges } from '../product/apply'
import { nextMigrationVersions } from '../product/migrations'
import { readRemovalMigrationSql } from '../product/notes-removal'
import type { ProductSpec } from '../product/spec'
import {
  assertSqlxAvailable,
  resolveDatabaseUrl,
  runDatabaseTask,
} from '../sqlx'
import type { Probe } from '../tools'
import { parseInitCommand } from './flags'
import {
  assertCleanWorktree,
  assertDatabaseReachable,
  assertNotesSamplePresent,
} from './guards'
import {
  assertInitChanges,
  listChangedFiles,
  type ChangedFile,
  type InitResult,
} from './report'

export interface InitOptions {
  root: string
  argv: string[]
  processEnv: NodeJS.ProcessEnv
  envContent: string | null
  probeSqlx: () => Probe
  runCommand: (spec: CommandSpec) => Promise<CommandResult>
  onCommand?: (spec: CommandSpec) => void
  now?: Date
}

async function runOfflineCheck(
  root: string,
  processEnv: NodeJS.ProcessEnv,
  databaseUrl: string,
  runCommand: (spec: CommandSpec) => Promise<CommandResult>,
  onCommand?: (spec: CommandSpec) => void,
): Promise<void> {
  const spec: CommandSpec = {
    name: 'offline build',
    command: 'cargo',
    args: ['check', '--all-targets', '--all-features'],
    cwd: join(root, 'backend'),
    env: {
      ...processEnv,
      DATABASE_URL: databaseUrl,
      SQLX_OFFLINE: 'true',
    },
  }
  onCommand?.(spec)
  requireSuccess(spec, await runCommand(spec))
}

export async function runInit(options: InitOptions): Promise<InitResult> {
  const spec: ProductSpec = parseInitCommand(options.argv)
  await assertCleanWorktree(options.root, options.runCommand)
  assertNotesSamplePresent(options.root)
  assertSqlxAvailable(options.probeSqlx())
  const database = resolveDatabaseUrl(options.processEnv, options.envContent)
  await assertDatabaseReachable(
    options.root,
    options.processEnv,
    database,
    options.runCommand,
    options.onCommand,
  )

  const existingMigrations = await readdir(
    join(options.root, 'backend', 'migrations'),
  )
  const versions = nextMigrationVersions(
    existingMigrations,
    options.now ?? new Date(),
  )
  await applyProductChanges({
    root: options.root,
    spec,
    versions,
    removalSql: readRemovalMigrationSql(options.root),
  })

  await runDatabaseTask('prepare', {
    root: options.root,
    processEnv: options.processEnv,
    envContent: options.envContent,
    probeSqlx: options.probeSqlx,
    runCommand: options.runCommand,
    onCommand: options.onCommand,
  })

  await runOfflineCheck(
    options.root,
    options.processEnv,
    database.url,
    options.runCommand,
    options.onCommand,
  )

  const changedFiles: ChangedFile[] = await listChangedFiles(
    options.root,
    options.runCommand,
  )
  assertInitChanges(changedFiles)
  return { spec, changedFiles }
}
