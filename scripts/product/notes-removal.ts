import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { migrationRelativePath } from './migrations'

export const notesSamplePaths = [
  'backend/src/product/notes',
  'backend/tests/product',
  'frontend/src/product/notes',
  'acceptance/product/notes',
] as const

export function notesRemovalMigrationPath(version: string): string {
  return migrationRelativePath(version, 'remove_notes')
}

export function readRemovalMigrationSql(repoRoot: string): string {
  const docs = readFileSync(join(repoRoot, 'docs', 'ARCHITECTURE.md'), 'utf8')
  const sectionStart = docs.indexOf('### Removing the Notes sample')
  if (sectionStart === -1) {
    throw new Error('ARCHITECTURE.md is missing the Notes removal section')
  }
  const remainder = docs.slice(sectionStart + 1)
  const nextHeading = remainder.search(/\n#{2,3} /)
  const section =
    nextHeading === -1
      ? docs.slice(sectionStart)
      : docs.slice(sectionStart, sectionStart + 1 + nextHeading)
  const match = section.match(/```sql\n([\s\S]*?)```/)
  if (!match) {
    throw new Error('ARCHITECTURE.md is missing the removal migration SQL')
  }
  return match[1].trim()
}
