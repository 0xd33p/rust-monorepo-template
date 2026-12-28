import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function utcStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('')
}

function stampSeconds(stamp: string): number {
  return (
    Date.UTC(
      Number(stamp.slice(0, 4)),
      Number(stamp.slice(4, 6)) - 1,
      Number(stamp.slice(6, 8)),
      Number(stamp.slice(8, 10)),
      Number(stamp.slice(10, 12)),
      Number(stamp.slice(12, 14)),
    ) / 1000
  )
}

export function nextMigrationVersions(
  existingMigrations: string[],
  now: Date,
): {
  templateVersion: string
  removalVersion: string
  featureVersion: string
} {
  let latest = 0
  let templateVersion = ''
  for (const name of existingMigrations) {
    const match = name.match(/^(\d{14})_/)
    if (!match) {
      continue
    }
    if (match[1] > templateVersion) {
      templateVersion = match[1]
    }
    latest = Math.max(latest, stampSeconds(match[1]))
  }
  const base = Math.max(Math.floor(now.getTime() / 1000), latest + 1)
  return {
    templateVersion,
    removalVersion: utcStamp(new Date(base * 1000)),
    featureVersion: utcStamp(new Date((base + 1) * 1000)),
  }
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
