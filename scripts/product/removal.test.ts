import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, test } from 'bun:test'
import { repoRoot } from '../repo'
import { applyProductChanges } from './apply'
import { isMigrationPath } from './migrations'
import { readRemovalMigrationSql } from './notes-removal'
import { isProductOwnedPath } from './paths'
import { defineProductSpec } from './spec'

async function write(root: string, path: string, content: string) {
  const target = join(root, path)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, content)
}

async function listFiles(root: string, dir = root): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await listFiles(root, path)))
    } else {
      files.push(path.slice(root.length + 1))
    }
  }
  return files.sort()
}

async function snapshot(root: string): Promise<Map<string, string>> {
  const entries = await Promise.all(
    (await listFiles(root)).map(async (path) => [
      path,
      await readFile(join(root, path), 'utf8'),
    ] as const),
  )
  return new Map(entries)
}

test('removal replaces only product-owned files and adds new migrations', async () => {
  const root = await mkdtemp(join(tmpdir(), 'product-removal-'))
  try {
    const spec = defineProductSpec({
      slug: 'invoices',
      name: 'Invoice Desk',
      pageTitle: 'Invoices',
      routePath: '/invoices',
      routeLabel: 'Hóa đơn',
      permissionCode: 'invoices:read',
      permissionLabel: 'Xem hóa đơn',
      authCopy: {
        loginDescription: 'Đăng nhập để xem hóa đơn.',
        registerDescription: 'Đăng ký để bắt đầu xem hóa đơn.',
      },
    })
    const versions = {
      templateVersion: '20261227000003',
      removalVersion: '20261230000000',
      featureVersion: '20261230000001',
    }
    const removalSql = readRemovalMigrationSql(repoRoot)
    const existingFiles: Record<string, string> = {
      'backend/migrations/20261227000003_create_notes.sql':
        'create table notes (id uuid primary key default gen_random_uuid());\n',
      'backend/migrations/20261228000001_add_monitoring_read_permission.sql':
        'insert into permissions (code, description) values (\'monitoring:read\', \'Read monitoring\');\n',
      'backend/src/main.rs': 'fn main() {}\n',
      'backend/src/product/mod.rs': 'mod notes;\n',
      'backend/src/product/notes/mod.rs': 'pub fn routes() {}\n',
      'backend/tests/product/notes.rs': '#[test] fn notes() {}\n',
      'frontend/src/App.tsx': 'export default function App() { return null }\n',
      'frontend/src/product/index.ts': 'export const product = null\n',
      'frontend/src/product/notes/NotesPage.tsx':
        'export default function NotesPage() { return null }\n',
      'acceptance/product/config.ts': 'export const productConfig = {}\n',
      'acceptance/product/notes/scenario.ts': 'export {}\n',
    }
    for (const [path, content] of Object.entries(existingFiles)) {
      await write(root, path, content)
    }
    const before = await snapshot(root)

    await applyProductChanges({ root, spec, versions, removalSql })
    const after = await snapshot(root)

    expect(existsSync(join(root, 'backend/src/product/notes'))).toBe(false)
    expect(existsSync(join(root, 'backend/tests/product/notes.rs'))).toBe(false)
    expect(existsSync(join(root, 'frontend/src/product/notes'))).toBe(false)
    expect(existsSync(join(root, 'acceptance/product/notes'))).toBe(false)

    for (const path of [
      'backend/migrations/20261227000003_create_notes.sql',
      'backend/migrations/20261228000001_add_monitoring_read_permission.sql',
      'backend/src/main.rs',
      'frontend/src/App.tsx',
    ]) {
      expect(after.get(path)).toBe(before.get(path))
    }

    const removed = [...before.keys()].filter((path) => !after.has(path))
    expect(removed.length).toBeGreaterThan(0)
    for (const path of removed) {
      expect(isProductOwnedPath(path)).toBe(true)
    }

    const changed = [...after.keys()].filter(
      (path) => before.get(path) !== after.get(path),
    )
    for (const path of changed) {
      expect(isProductOwnedPath(path) || isMigrationPath(path)).toBe(true)
    }

    const newMigrations = changed.filter((path) => isMigrationPath(path))
    expect(newMigrations.sort()).toEqual(
      [
        `backend/migrations/${versions.removalVersion}_remove_notes.sql`,
        `backend/migrations/${versions.featureVersion}_add_${spec.slug}_permission.sql`,
      ].sort(),
    )
    expect(
      after.get(
        `backend/migrations/${versions.removalVersion}_remove_notes.sql`,
      ),
    ).toBe(`${removalSql}\n`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
