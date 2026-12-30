export interface ProductMigrationVersions {
  templateVersion: string
  removalVersion: string
  featureVersion: string
}

const stampPattern = /^\d{14}$/
const migrationPathPattern = /^backend\/migrations\/\d{14}_[a-z0-9_]+\.sql$/
const descriptionPattern = /^[a-z0-9_]+$/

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

function nextMigrationBaseSeconds(
  existingMigrations: string[],
  now: Date,
  reservedMigrations: string[],
): number {
  const latest = Math.max(
    latestStamp(existingMigrations),
    latestStamp(reservedMigrations),
  )
  return Math.max(Math.floor(now.getTime() / 1000), latest + 1)
}

export function nextMigrationVersion(
  existingMigrations: string[],
  now: Date,
  reservedMigrations: string[] = existingMigrations,
): string {
  return utcStamp(
    new Date(
      nextMigrationBaseSeconds(
        existingMigrations,
        now,
        reservedMigrations,
      ) * 1000,
    ),
  )
}

export function nextMigrationVersions(
  existingMigrations: string[],
  now: Date,
  reservedMigrations: string[] = existingMigrations,
): ProductMigrationVersions {
  let templateVersion = ''
  for (const name of existingMigrations) {
    const match = name.match(/^(\d{14})_/)
    if (match && match[1] > templateVersion) {
      templateVersion = match[1]
    }
  }
  const base = nextMigrationBaseSeconds(
    existingMigrations,
    now,
    reservedMigrations,
  )
  return {
    templateVersion,
    removalVersion: utcStamp(new Date(base * 1000)),
    featureVersion: utcStamp(new Date((base + 1) * 1000)),
  }
}

export function assertMigrationOrder(
  versions: ProductMigrationVersions,
): void {
  if (versions.removalVersion >= versions.featureVersion) {
    throw new Error(
      `Product migration order must place removal ${versions.removalVersion} before feature ${versions.featureVersion}`,
    )
  }
  if (
    versions.templateVersion !== '' &&
    versions.removalVersion <= versions.templateVersion
  ) {
    throw new Error(
      `Product migration ${versions.removalVersion} must be newer than template migration ${versions.templateVersion}`,
    )
  }
}

export function migrationRelativePath(
  version: string,
  description: string,
): string {
  if (!stampPattern.test(version)) {
    throw new Error(
      `Migration version ${version} must be a 14-digit UTC timestamp`,
    )
  }
  if (!descriptionPattern.test(description)) {
    throw new Error(
      `Migration description ${description} must use lowercase letters, digits, or underscores`,
    )
  }
  return `backend/migrations/${version}_${description}.sql`
}

export function isMigrationPath(path: string): boolean {
  return migrationPathPattern.test(path)
}
