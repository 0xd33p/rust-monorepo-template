import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  writeBackendMigrations,
  writeBackendProduct,
  writeBackendTests,
} from './backend'
import { writeProductFrontend } from './frontend'
import type { ProductMigrationVersions } from './migrations'
import { notesSamplePaths } from './notes-removal'
import type { ProductSpec } from './spec'

export interface ApplyProductOptions {
  root: string
  spec: ProductSpec
  versions: ProductMigrationVersions
  removalSql: string
}

export async function removeNotesSample(root: string): Promise<void> {
  for (const path of notesSamplePaths) {
    await rm(join(root, path), { recursive: true, force: true })
  }
}

export async function applyProductChanges({
  root,
  spec,
  versions,
  removalSql,
}: ApplyProductOptions): Promise<void> {
  await removeNotesSample(root)
  await writeBackendProduct(root, spec)
  await writeBackendMigrations(root, spec, versions, removalSql)
  await writeBackendTests(root, spec, versions.templateVersion)
  await writeProductFrontend(root, spec)
}
