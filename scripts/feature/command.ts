import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  applyFeatureChanges,
  buildFeatureChanges,
} from '../product/feature-scaffold'
import { findFeatureDuplicates } from '../product/feature-duplicates'
import { readFeatureWorkspace } from '../product/feature-workspace'
import { nextMigrationVersion } from '../product/migrations'
import type { ProductSpec } from '../product/spec'
import { parseFeatureCommand } from './flags'

export interface FeatureNewOptions {
  root: string
  argv: string[]
  now?: Date
}

export interface FeatureChangedFile {
  status: 'A' | 'M'
  path: string
}

export interface FeatureNewResult {
  spec: ProductSpec
  changedFiles: FeatureChangedFile[]
}

export async function runFeatureNew(
  options: FeatureNewOptions,
): Promise<FeatureNewResult> {
  const spec = parseFeatureCommand(options.argv)
  const workspace = await readFeatureWorkspace(options.root)
  const migrationNames = await readdir(join(options.root, 'backend', 'migrations'))
  const duplicates = findFeatureDuplicates(
    options.root,
    workspace,
    spec,
    migrationNames,
  )
  if (duplicates.length > 0) {
    throw new Error(
      `Cannot create feature "${spec.slug}":\n${duplicates
        .map((violation) => `  ${violation}`)
        .join('\n')}`,
    )
  }
  const migrationVersion = nextMigrationVersion(
    migrationNames,
    options.now ?? new Date(),
  )
  const changes = buildFeatureChanges(workspace, spec, migrationVersion)
  await applyFeatureChanges(options.root, changes)
  return {
    spec,
    changedFiles: changes.map((change) => ({
      status: change.status,
      path: change.path,
    })),
  }
}
