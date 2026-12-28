import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeBackendMigrations, writeBackendProduct } from './backend'
import { featureTestSource } from './backend-feature-test'
import { migrationTestSource } from './backend-migration-test'
import { writeFrontendProduct } from './frontend'
import { readRemovalMigrationSql } from './versions'

export async function applySampleProductChanges(
  root: string,
  templateVersion: string,
  removalVersion: string,
  featureVersion: string,
): Promise<void> {
  for (const path of [
    'backend/src/product/notes',
    'backend/tests/product',
    'frontend/src/product/notes',
    'acceptance/product/notes',
  ]) {
    await rm(join(root, path), { recursive: true, force: true })
  }
  await mkdir(join(root, 'backend/tests/product'), { recursive: true })

  await writeBackendProduct(root)
  await writeBackendMigrations(
    root,
    removalVersion,
    featureVersion,
    readRemovalMigrationSql(root),
  )
  await writeFile(
    join(root, 'backend/tests/product/main.rs'),
    `#[path = "../common/mod.rs"]
mod common;
mod feature;
mod migration;
`,
  )
  await writeFile(
    join(root, 'backend/tests/product/feature.rs'),
    featureTestSource,
  )
  await writeFile(
    join(root, 'backend/tests/product/migration.rs'),
    migrationTestSource(templateVersion),
  )
  await writeFrontendProduct(root)
}
