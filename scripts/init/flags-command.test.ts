import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'bun:test'
import { runInit } from './command'
import {
  createFixture,
  createHybridRunner,
  snapshot,
  writeText,
} from './test-support'

const envContent =
  'DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter\n'
const now = new Date('2026-12-30T10:30:00Z')

test('init flags flow into the generated product contract and migrations', async () => {
  const root = await createFixture()
  try {
    const runner = createHybridRunner({ root })
    const result = await runInit({
      root,
      argv: [
        '--name',
        'Công ty Hòa Bình',
        '--route=/invoices',
        '--label',
        'Hóa đơn',
      ],
      processEnv: {},
      envContent,
      probeSqlx: () => ({ available: true, version: '0.9.1' }),
      runCommand: runner.runCommand,
      now,
    })
    expect(result.spec).toMatchObject({
      slug: 'starter',
      name: 'Công ty Hòa Bình',
      pageTitle: 'Công ty Hòa Bình',
      routePath: '/invoices',
      routeLabel: 'Hóa đơn',
      permissionCode: 'starter:read',
      permissionLabel: 'Xem trang chính',
      logo: '/logo-square-light.svg',
    })

    const routeSource = await readFile(
      join(root, 'backend', 'src', 'product', 'starter.rs'),
      'utf8',
    )
    expect(routeSource).toContain(
      'Router::new().route("/invoices", get(list_starter))',
    )
    const featureTest = await readFile(
      join(root, 'backend', 'tests', 'product', 'feature.rs'),
      'utf8',
    )
    expect(featureTest).toContain('.uri("/api/invoices")')
    const permissionPath = result.changedFiles.find((change) =>
      change.path.endsWith('_add_starter_permission.sql'),
    )?.path
    expect(permissionPath).toBeDefined()
    const permissionMigration = await readFile(
      join(root, permissionPath ?? ''),
      'utf8',
    )
    expect(permissionMigration).toContain('starter:read')
    expect(permissionMigration).toContain("'admin', 'member'")

    const indexSource = await readFile(
      join(root, 'frontend', 'src', 'product', 'index.ts'),
      'utf8',
    )
    expect(indexSource).toContain("name: 'Công ty Hòa Bình'")
    expect(indexSource).toContain("pageTitle: 'Công ty Hòa Bình'")
    expect(indexSource).toContain("homePath: '/invoices'")
    expect(indexSource).toContain("path: '/invoices', label: 'Hóa đơn'")
    expect(indexSource).toContain("'starter:read': 'Xem trang chính'")
    await writeText(
      root,
      'frontend/src/product/StarterPage.tsx',
      'export default function StarterPage() { return null }\n',
    )
    const { product } = await import(
      pathToFileURL(join(root, 'frontend/src/product/index.ts')).href
    )
    expect(product.name).toBe('Công ty Hòa Bình')
    expect(product.pageTitle).toBe('Công ty Hòa Bình')
    expect(product.homePath).toBe('/invoices')
    expect(product.routes[0]).toEqual({
      path: '/invoices',
      label: 'Hóa đơn',
      component: expect.any(Function),
    })
    expect(product.permissionLabels).toEqual({
      'starter:read': 'Xem trang chính',
    })
    expect(product.authCopy).toEqual({
      loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
      registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
    })

    const { productConfig } = await import(
      pathToFileURL(join(root, 'acceptance/product/config.ts')).href
    )
    expect(productConfig).toMatchObject({
      name: 'Công ty Hòa Bình',
      pageTitle: 'Công ty Hòa Bình',
      homePath: '/invoices',
      homeLinkLabel: 'Về Công ty Hòa Bình',
      routeLabels: { '/invoices': 'Hóa đơn' },
      permissionCodes: ['starter:read'],
      permissionLabels: { 'starter:read': 'Xem trang chính' },
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a failed cache regeneration rejects without reporting success', async () => {
  const root = await createFixture()
  try {
    const before = await snapshot(root)
    const runner = createHybridRunner({ root, prepareFails: true })
    await expect(
      runInit({
        root,
        argv: [],
        processEnv: {},
        envContent,
        probeSqlx: () => ({ available: true, version: '0.9.1' }),
        runCommand: runner.runCommand,
        now,
      }),
    ).rejects.toThrow('cargo sqlx prepare -- --all-features failed')
    const after = await snapshot(root)
    expect([...after.keys()]).not.toEqual([...before.keys()])
    expect(
      [...after.keys()].some((path) => path.includes('_remove_notes.sql')),
    ).toBe(true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
