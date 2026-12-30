import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from '../repo'
import {
  addSecondsToStamp,
  assertMigrationOrder,
  isMigrationPath,
  migrationRelativePath,
  nextMigrationVersion,
  nextMigrationVersions,
  utcStamp,
} from './migrations'
import {
  notesRemovalMigrationPath,
  readRemovalMigrationSql,
} from './notes-removal'

test('utcStamp formats UTC timestamps to the second', () => {
  expect(utcStamp(new Date('2026-12-30T08:09:10Z'))).toBe('20261230080910')
  expect(utcStamp(new Date('2026-01-01T23:30:00-05:00'))).toBe(
    '20260102043000',
  )
  expect(addSecondsToStamp('20261231235959', 1)).toBe('20270101000000')
})

test('nextMigrationVersions stays strictly newer than previous and reserved migrations', () => {
  const existing = [
    '20260101000000_template.sql',
    '20260103000000_later.sql',
  ]
  const behind = nextMigrationVersions(
    existing,
    new Date('2026-01-02T00:00:00Z'),
  )
  expect(behind.templateVersion).toBe('20260103000000')
  expect(behind.removalVersion).toBe('20260103000001')
  expect(behind.featureVersion).toBe('20260103000002')

  const reserved = nextMigrationVersions(
    ['20260101000000_template.sql'],
    new Date('2026-01-01T00:00:00Z'),
    ['20260102000000_late_template.sql'],
  )
  expect(reserved.removalVersion > '20260102000000').toBe(true)
  expect(reserved.featureVersion > reserved.removalVersion).toBe(true)

  const ahead = nextMigrationVersions(
    ['20260101000000_template.sql'],
    new Date('2026-01-05T12:34:56Z'),
  )
  expect(ahead.removalVersion).toBe('20260105123456')
  expect(ahead.featureVersion).toBe('20260105123457')
})

test('nextMigrationVersion returns one strictly newer second-precision stamp', () => {
  const existing = [
    '20260101000000_template.sql',
    '20260103000000_later.sql',
  ]
  expect(nextMigrationVersion(existing, new Date('2026-01-02T00:00:00Z'))).toBe(
    '20260103000001',
  )
  expect(nextMigrationVersion(existing, new Date('2026-01-05T12:34:56Z'))).toBe(
    '20260105123456',
  )
  expect(
    nextMigrationVersion(
      ['20260101000000_template.sql'],
      new Date('2026-01-01T00:00:00Z'),
      ['20260102000000_late_template.sql'],
    ),
  ).toBe('20260102000001')
})

test('assertMigrationOrder rejects unordered or colliding product migrations', () => {
  expect(() =>
    assertMigrationOrder({
      templateVersion: '20260101000000',
      removalVersion: '20260102000000',
      featureVersion: '20260102000001',
    }),
  ).not.toThrow()
  expect(() =>
    assertMigrationOrder({
      templateVersion: '20260102000000',
      removalVersion: '20260102000000',
      featureVersion: '20260102000001',
    }),
  ).toThrow('must be newer than template migration')
  expect(() =>
    assertMigrationOrder({
      templateVersion: '20260101000000',
      removalVersion: '20260103000000',
      featureVersion: '20260102000000',
    }),
  ).toThrow('must place removal')
})

test('migration paths use second-precision UTC stamps and lowercase descriptions', () => {
  expect(migrationRelativePath('20261230000000', 'remove_notes')).toBe(
    'backend/migrations/20261230000000_remove_notes.sql',
  )
  expect(notesRemovalMigrationPath('20261230000000')).toBe(
    'backend/migrations/20261230000000_remove_notes.sql',
  )
  expect(isMigrationPath('backend/migrations/20261230000000_remove_notes.sql')).toBe(
    true,
  )
  for (const path of [
    '/backend/migrations/20261230000000_remove_notes.sql',
    'backend/migrations/2026123000000_remove_notes.sql',
    'backend/migrations/20261230000000_Remove_Notes.sql',
    'backend/migrations/20261230000000_remove-notes.sql',
  ]) {
    expect(isMigrationPath(path)).toBe(false)
  }
  expect(() => migrationRelativePath('2026123000000', 'remove_notes')).toThrow(
    '14-digit UTC timestamp',
  )
  expect(() => migrationRelativePath('20261230000000', 'Remove Notes')).toThrow(
    'lowercase letters, digits, or underscores',
  )
})

test('removal migration SQL matches the documented forward-only procedure', () => {
  const sql = readRemovalMigrationSql(repoRoot)
  const expected = `alter table role_permissions disable trigger role_permissions_protect_builtin;

delete from role_permissions
where permission_code like 'notes:%';

delete from permissions
where code like 'notes:%';

drop table notes;

alter table role_permissions enable trigger role_permissions_protect_builtin;`
  expect(
    sql
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .trim(),
  ).toBe(expected)
})

test('removal migration SQL reader rejects documents without the removal section', async () => {
  const root = await mkdtemp(join(tmpdir(), 'product-docs-'))
  try {
    await mkdir(join(root, 'docs'), { recursive: true })
    await writeFile(join(root, 'docs', 'ARCHITECTURE.md'), '# Architecture\n')
    expect(() => readRemovalMigrationSql(root)).toThrow(
      'missing the Notes removal section',
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
