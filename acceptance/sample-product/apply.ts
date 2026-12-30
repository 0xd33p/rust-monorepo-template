import { applyProductChanges } from '../../scripts/product/apply'
import { readRemovalMigrationSql } from '../../scripts/product/notes-removal'
import { sampleProductSpec } from './spec'

export async function applySampleProductChanges(
  root: string,
  templateVersion: string,
  removalVersion: string,
  featureVersion: string,
): Promise<void> {
  await applyProductChanges({
    root,
    spec: sampleProductSpec,
    versions: { templateVersion, removalVersion, featureVersion },
    removalSql: readRemovalMigrationSql(root),
  })
}
