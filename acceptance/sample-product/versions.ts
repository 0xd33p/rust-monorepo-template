import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface ReleaseTag {
  name: string
  commit: string
}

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

export function addSecondsToStamp(stamp: string, seconds: number): string {
  return utcStamp(new Date((stampSeconds(stamp) + seconds) * 1000))
}

function latestStamp(names: string[]): number {
  let latest = 0
  for (const name of names) {
    const match = name.match(/^(\d{14})_/)
    if (match) {
      latest = Math.max(latest, stampSeconds(match[1]))
    }
  }
  return latest
}

export function nextMigrationVersions(
  existingMigrations: string[],
  now: Date,
  reservedMigrations: string[] = existingMigrations,
): {
  templateVersion: string
  removalVersion: string
  featureVersion: string
} {
  let templateVersion = ''
  for (const name of existingMigrations) {
    const match = name.match(/^(\d{14})_/)
    if (match && match[1] > templateVersion) {
      templateVersion = match[1]
    }
  }
  const latest = Math.max(
    latestStamp(existingMigrations),
    latestStamp(reservedMigrations),
  )
  const base = Math.max(Math.floor(now.getTime() / 1000), latest + 1)
  return {
    templateVersion,
    removalVersion: utcStamp(new Date(base * 1000)),
    featureVersion: utcStamp(new Date((base + 1) * 1000)),
  }
}

export function parseReleaseTag(
  name: string,
): [number, number, number] | null {
  const match = name.match(/^v(\d+)\.(\d+)\.(\d+)$/)
  if (!match) {
    return null
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compareVersions(
  left: [number, number, number],
  right: [number, number, number],
): number {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] - right[index]
    }
  }
  return 0
}

export function selectPreviousReleaseTag(
  tags: ReleaseTag[],
  headCommit: string,
  hasCandidateChanges: boolean,
): ReleaseTag | undefined {
  const candidates = tags
    .map((tag) => ({ tag, version: parseReleaseTag(tag.name) }))
    .filter(
      (
        entry,
      ): entry is { tag: ReleaseTag; version: [number, number, number] } =>
        entry.version !== null,
    )
    .sort((left, right) => compareVersions(right.version, left.version))
  for (const { tag } of candidates) {
    if (tag.commit !== headCommit || hasCandidateChanges) {
      return tag
    }
  }
  return undefined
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
