export interface ChangedFile {
  status: string
  path: string
  previousPath?: string
}

const productOwnedPrefixes = [
  'backend/src/product/',
  'backend/tests/product/',
  'frontend/src/product/',
  'frontend/public/',
  'acceptance/product/',
] as const

const generatedPrefixes = ['backend/.sqlx/'] as const

const migrationPath = /^backend\/migrations\/\d{14}_[a-z0-9_]+\.sql$/

export function parsePorcelain(output: string): ChangedFile[] {
  const tokens = output.split('\0').filter(Boolean)
  const changes: ChangedFile[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const entry = tokens[index]
    const status = entry.slice(0, 2)
    const path = entry.slice(3)
    const change: ChangedFile = { status, path }
    if (status.includes('R') || status.includes('C')) {
      index += 1
      change.previousPath = tokens[index]
    }
    changes.push(change)
  }
  return changes
}

function isNewMigration(change: ChangedFile, path: string): boolean {
  return (
    path === change.path &&
    change.previousPath === undefined &&
    migrationPath.test(path) &&
    (change.status === '??' || change.status.startsWith('A'))
  )
}

export function assertProductOwnedChanges(changes: ChangedFile[]): void {
  const violations: string[] = []
  for (const change of changes) {
    const paths = change.previousPath
      ? [change.previousPath, change.path]
      : [change.path]
    for (const path of paths) {
      if (path.startsWith('backend/migrations/')) {
        if (!isNewMigration(change, path)) {
          violations.push(
            `${change.status.trim()} ${path} (published migrations are append-only)`,
          )
        }
        continue
      }
      if (generatedPrefixes.some((prefix) => path.startsWith(prefix))) {
        continue
      }
      if (!productOwnedPrefixes.some((prefix) => path.startsWith(prefix))) {
        violations.push(`${change.status.trim()} ${path}`)
      }
    }
  }
  if (violations.length > 0) {
    throw new Error(
      `Sample product changed template-owned files:\n${violations.join('\n')}`,
    )
  }
}
