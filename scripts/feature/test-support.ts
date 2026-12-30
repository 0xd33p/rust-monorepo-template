import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect } from 'bun:test'
import { repoRoot } from '../repo'
import { applyProductChanges } from '../product/apply'
import { isMigrationPath } from '../product/migrations'
import { readRemovalMigrationSql } from '../product/notes-removal'
import { isProductOwnedPath } from '../product/paths'
import { defineProductSpec, type ProductSpec } from '../product/spec'

const copiedPaths = [
  'backend/src/product',
  'backend/tests/product',
  'backend/migrations',
  'acceptance/config.ts',
  'frontend/src/routing.ts',
]

export const starterSpec = defineProductSpec({
  slug: 'starter',
  name: 'Sản phẩm của tôi',
  pageTitle: 'Sản phẩm của tôi',
  routePath: '/starter',
  routeLabel: 'Trang chính',
  permissionCode: 'starter:read',
  permissionLabel: 'Xem trang chính',
})

export async function writeText(
  root: string,
  path: string,
  content: string,
): Promise<void> {
  const target = join(root, path)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, content)
}

export async function createTemplateFixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'feature-new-'))
  for (const path of copiedPaths) {
    await cp(join(repoRoot, path), join(root, path), { recursive: true })
  }
  await cp(
    join(repoRoot, 'frontend', 'src', 'product', 'index.ts'),
    join(root, 'frontend', 'src', 'product', 'index.ts'),
  )
  await cp(
    join(repoRoot, 'acceptance', 'product', 'config.ts'),
    join(root, 'acceptance', 'product', 'config.ts'),
  )
  await writeText(
    root,
    'frontend/src/product/notes/NotesPage.tsx',
    'export default function NotesPage() { return null }\n',
  )
  return root
}

export async function createInitializedFixture(): Promise<string> {
  const root = await createTemplateFixture()
  await applyProductChanges({
    root,
    spec: starterSpec,
    versions: {
      templateVersion: '20261229184000',
      removalVersion: '20261230000000',
      featureVersion: '20261230000001',
    },
    removalSql: readRemovalMigrationSql(repoRoot),
  })
  await writeText(
    root,
    'frontend/src/product/StarterPage.tsx',
    'export default function StarterPage() { return null }\n',
  )
  return root
}

export async function listFiles(root: string, dir = root): Promise<string[]> {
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

export async function snapshot(root: string): Promise<Map<string, string>> {
  const entries = await Promise.all(
    (await listFiles(root)).map(async (path) => [
      path,
      await readFile(join(root, path), 'utf8'),
    ] as const),
  )
  return new Map(entries)
}

export async function readText(root: string, path: string): Promise<string> {
  return readFile(join(root, path), 'utf8')
}

export async function removeFixture(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true })
}

export function assertOnlyProductChanges(
  before: Map<string, string>,
  after: Map<string, string>,
  changedFiles: Array<{ status: 'A' | 'M'; path: string }>,
): { added: string[]; modified: string[] } {
  const removed = [...before.keys()].filter((path) => !after.has(path))
  expect(removed).toEqual([])
  for (const [path, content] of before) {
    if (path.startsWith('backend/migrations/')) {
      expect(after.get(path)).toBe(content)
    }
  }
  const added = [...after.keys()]
    .filter((path) => !before.has(path))
    .sort()
  const modified = [...after.keys()]
    .filter((path) => before.has(path) && before.get(path) !== after.get(path))
    .sort()
  for (const path of [...added, ...modified]) {
    expect(
      !path.startsWith('backend/.sqlx/') &&
        (isProductOwnedPath(path) ||
          (isMigrationPath(path) && added.includes(path))),
    ).toBe(true)
  }
  const actualChanges = [
    ...added.map((path) => ({ status: 'A' as const, path })),
    ...modified.map((path) => ({ status: 'M' as const, path })),
  ].sort((left, right) => (left.path < right.path ? -1 : 1))
  expect(changedFiles).toEqual(actualChanges)
  return { added, modified }
}

export const invoicesSpec: ProductSpec = defineProductSpec({
  slug: 'invoices',
  name: 'Hóa đơn',
  pageTitle: 'Hóa đơn',
  routePath: '/invoices',
  routeLabel: 'Hóa đơn',
  permissionCode: 'invoices:read',
  permissionLabel: 'Xem hóa đơn',
})
