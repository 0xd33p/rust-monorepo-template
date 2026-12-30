import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'bun:test'
import { isMigrationPath, nextMigrationVersions } from '../product/migrations'
import { readRemovalMigrationSql } from '../product/notes-removal'
import { isGeneratedPath, isProductOwnedPath } from '../product/paths'
import { repoRoot } from '../repo'
import { runInit } from './command'
import { formatInitOutput } from './report'
import {
  commandLines,
  createFixture,
  createHybridRunner,
  listFiles,
  snapshot,
  writeText,
} from './test-support'

const envContent =
  'DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter\n'
const now = new Date('2026-12-30T10:00:00Z')
const removalSql = readRemovalMigrationSql(repoRoot)

async function runDefaults(root: string) {
  const runner = createHybridRunner({ root })
  const result = await runInit({
    root,
    argv: [],
    processEnv: {},
    envContent,
    probeSqlx: () => ({ available: true, version: '0.9.1' }),
    runCommand: runner.runCommand,
    now,
  })
  return { runner, result }
}

test('init succeeds with defaults and changes only allowed files', async () => {
  const root = await createFixture()
  try {
    const before = await snapshot(root)
    const migrations = await listFiles(root, join(root, 'backend/migrations'))
    const existingMigrations = migrations.map(
      (path) => path.split('/').pop() ?? '',
    )
    const versions = nextMigrationVersions(existingMigrations, now)
    const published = new Map(
      [...before].filter(([path]) => path.startsWith('backend/migrations/')),
    )

    const { runner, result } = await runDefaults(root)
    expect(result.spec.name).toBe('Sản phẩm của tôi')
    expect(result.spec.routePath).toBe('/starter')
    expect(result.spec.permissionCode).toBe('starter:read')
    expect(result.spec.permissionLabel).toBe('Xem trang chính')
    expect(result.spec.authCopy).toEqual({
      loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
      registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
    })

    const after = await snapshot(root)
    for (const [path, content] of published) {
      expect(after.get(path)).toBe(content)
    }
    const removed = [...before.keys()].filter((path) => !after.has(path))
    expect(removed.length).toBeGreaterThan(0)
    for (const path of removed) {
      expect(isProductOwnedPath(path) || isGeneratedPath(path)).toBe(true)
    }
    const changed = [...after.keys()].filter(
      (path) => before.get(path) !== after.get(path),
    )
    for (const path of changed) {
      expect(
        isProductOwnedPath(path) ||
          isGeneratedPath(path) ||
          (isMigrationPath(path) && !published.has(path)),
      ).toBe(true)
    }

    const removalPath = `backend/migrations/${versions.removalVersion}_remove_notes.sql`
    const permissionPath = `backend/migrations/${versions.featureVersion}_add_starter_permission.sql`
    expect(after.get(removalPath)).toBe(`${removalSql}\n`)
    const permissionMigration = after.get(permissionPath) ?? ''
    expect(permissionMigration).toContain(
      "values ('starter:read', 'Read starter')",
    )
    expect(permissionMigration).toContain(
      "select id, 'starter:read' from roles where key in ('admin', 'member');",
    )

    const productDir = join(root, 'backend', 'src', 'product')
    const moduleSource = await readFile(join(productDir, 'mod.rs'), 'utf8')
    expect(moduleSource).toContain('mod starter;')
    expect(moduleSource).toContain('pub use permission::{ProductPermission, StarterRead};')
    expect(moduleSource).toContain('Router::new().merge(starter::routes())')
    const permissionSource = await readFile(join(productDir, 'permission.rs'), 'utf8')
    expect(permissionSource).toContain('Self::StarterRead => "starter:read"')
    const operationSource = await readFile(
      join(productDir, 'database_operation.rs'),
      'utf8',
    )
    expect(operationSource).toContain('Self::StarterList => "starter_list"')
    const routeSource = await readFile(join(productDir, 'starter.rs'), 'utf8')
    expect(routeSource).toContain('Router::new().route("/starter", get(list_starter))')
    expect(routeSource).toContain('_permission: PermissionUser<StarterRead>')
    expect(routeSource).toContain('ProductDatabaseOperation::StarterList')
    expect(routeSource).toContain('sqlx::query("select 1")')
    expect(routeSource).toContain('"starter": []')

    const testDir = join(root, 'backend', 'tests', 'product')
    expect(await readFile(join(testDir, 'main.rs'), 'utf8')).toContain(
      'mod feature;',
    )
    const featureTest = await readFile(join(testDir, 'feature.rs'), 'utf8')
    expect(featureTest).toContain('.uri("/api/starter")')
    expect(featureTest).toContain('authorized.json()["starter"]')
    const migrationTest = await readFile(join(testDir, 'migration.rs'), 'utf8')
    expect(migrationTest).toContain("'starter:read'")
    expect(migrationTest).toContain(`run_to(${versions.templateVersion}, &pool)`)

    const pageSource = await readFile(
      join(root, 'frontend', 'src', 'product', 'StarterPage.tsx'),
      'utf8',
    )
    expect(pageSource).toContain('export default function StarterPage(')
    expect(pageSource).toContain('const product = useProduct()')
    expect(pageSource).toContain('Đăng xuất')
    const indexSource = await readFile(
      join(root, 'frontend', 'src', 'product', 'index.ts'),
      'utf8',
    )
    expect(indexSource).toContain("name: 'Sản phẩm của tôi'")
    expect(indexSource).toContain("pageTitle: 'Sản phẩm của tôi'")
    expect(indexSource).toContain("homePath: '/starter'")
    expect(indexSource).toContain("'starter:read': 'Xem trang chính'")
    expect(indexSource).toContain("path: '/starter', label: 'Trang chính'")
    expect(indexSource).toContain("loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.'")
    await writeText(
      root,
      'frontend/src/product/StarterPage.tsx',
      'export default function StarterPage() { return null }\n',
    )
    const { product } = await import(
      pathToFileURL(join(root, 'frontend/src/product/index.ts')).href
    )
    expect(product.name).toBe('Sản phẩm của tôi')
    expect(product.homePath).toBe('/starter')
    expect(product.routes[0].label).toBe('Trang chính')
    expect(product.permissionLabels).toEqual({
      'starter:read': 'Xem trang chính',
    })

    const { productConfig } = await import(
      pathToFileURL(join(root, 'acceptance/product/config.ts')).href
    )
    expect(productConfig).toMatchObject({
      name: 'Sản phẩm của tôi',
      pageTitle: 'Sản phẩm của tôi',
      logo: '/logo-square-light.svg',
      homePath: '/starter',
      homeLinkLabel: 'Về Sản phẩm của tôi',
      routeLabels: { '/starter': 'Trang chính' },
      permissionCodes: ['starter:read'],
      permissionLabels: { 'starter:read': 'Xem trang chính' },
    })
    const acceptanceIndex = await import(
      pathToFileURL(join(root, 'acceptance/product/index.ts')).href
    )
    expect(acceptanceIndex.productConfig).toEqual(productConfig)
    expect(typeof acceptanceIndex.runProductAcceptance).toBe('function')

    const paths = result.changedFiles.map((change) => change.path)
    expect(paths).toContain(removalPath)
    expect(paths).toContain(permissionPath)
    expect(paths).toContain('backend/src/product/starter.rs')
    expect(paths).toContain('backend/src/product/notes/mod.rs')
    expect(paths).toContain('frontend/src/product/StarterPage.tsx')
    expect(paths).toContain('backend/.sqlx/query-starter.json')
    expect(paths).toContain('backend/.sqlx/query-old.json')
    const output = formatInitOutput(result)
    expect(output).toContain(
      'Initialized product "Sản phẩm của tôi" at /starter.',
    )
    expect(output).toContain(removalPath)
    expect(output).toContain('backend/.sqlx/query-starter.json')

    expect(commandLines(runner.specs)).toEqual([
      'cargo sqlx migrate info',
      'cargo sqlx migrate run',
      'cargo sqlx prepare -- --all-features',
      'cargo clean -p app-backend',
      'cargo check --all-targets --all-features',
    ])
    for (const spec of runner.specs) {
      if (spec.command !== 'cargo') {
        continue
      }
      expect(spec.env?.DATABASE_URL).toBe(
        'postgres://starter:starter@127.0.0.1:5432/starter',
      )
      if (spec.args[0] === 'check' || spec.args[0] === 'clean') {
        expect(spec.env?.SQLX_OFFLINE).toBe('true')
      } else {
        expect(spec.env?.SQLX_OFFLINE).toBe('false')
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
