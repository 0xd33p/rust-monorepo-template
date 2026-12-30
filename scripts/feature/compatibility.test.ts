import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'bun:test'
import { runFeatureNew } from './command'
import {
  assertOnlyProductChanges,
  createInitializedFixture,
  createTemplateFixture,
  readText,
  removeFixture,
  snapshot,
  writeText,
} from './test-support'

test('feature:new composes with an initialized product and keeps the starter feature', async () => {
  const root = await createInitializedFixture()
  try {
    const before = await snapshot(root)
    const result = await runFeatureNew({
      root,
      argv: ['invoices', '--label', 'Hóa đơn'],
      now: new Date('2026-12-30T12:00:00Z'),
    })
    const after = await snapshot(root)
    const { added } = assertOnlyProductChanges(
      before,
      after,
      result.changedFiles,
    )
    expect(added).toContain(
      'backend/migrations/20261230120000_add_invoices_permission.sql',
    )

    const modSource = await readText(root, 'backend/src/product/mod.rs')
    expect(modSource).toContain('mod starter;')
    expect(modSource).toContain('mod invoices;')
    expect(modSource).toContain('StarterRead')
    expect(modSource).toContain('InvoicesRead')
    expect(modSource).toContain('.merge(starter::routes())')
    expect(modSource).toContain('.merge(invoices::routes())')
    expect(modSource).not.toContain('mod notes;')

    const permissionSource = await readText(
      root,
      'backend/src/product/permission.rs',
    )
    expect(permissionSource).toContain('Self::StarterRead => "starter:read"')
    expect(permissionSource).toContain('Self::InvoicesRead => "invoices:read"')
    expect(permissionSource).toContain('pub struct StarterRead;')
    expect(permissionSource).toContain('pub struct InvoicesRead;')
    expect(permissionSource).toContain('[Self; 2]')
    const operationSource = await readText(
      root,
      'backend/src/product/database_operation.rs',
    )
    expect(operationSource).toContain('Self::StarterList => "starter_list"')
    expect(operationSource).toContain('Self::InvoicesList => "invoices_list"')

    const mainSource = await readText(root, 'backend/tests/product/main.rs')
    expect(mainSource).toContain('mod feature;')
    expect(mainSource).toContain('mod migration;')
    expect(mainSource).toContain('mod feature_invoices;')

    const indexSource = await readText(root, 'frontend/src/product/index.ts')
    expect(indexSource).toContain("homePath: '/starter'")
    expect(indexSource).toContain("'starter:read': 'Xem trang chính'")
    expect(indexSource).toContain("'invoices:read': 'Xem hóa đơn'")
    expect(indexSource).toContain(
      "{ path: '/starter', label: 'Trang chính', component: StarterPage }",
    )
    expect(indexSource).toContain(
      "{ path: '/invoices', label: 'Hóa đơn', component: InvoicesPage }",
    )

    await writeText(
      root,
      'frontend/src/product/InvoicesPage.tsx',
      'export default function InvoicesPage() { return null }\n',
    )
    const { product } = await import(
      pathToFileURL(join(root, 'frontend/src/product/index.ts')).href
    )
    expect(product.homePath).toBe('/starter')
    expect(product.routes).toHaveLength(2)
    expect(product.permissionLabels).toEqual({
      'starter:read': 'Xem trang chính',
      'invoices:read': 'Xem hóa đơn',
    })
    const { productConfig } = await import(
      pathToFileURL(join(root, 'acceptance/product/config.ts')).href
    )
    expect(productConfig.homePath).toBe('/starter')
    expect(productConfig.routeLabels).toMatchObject({
      '/starter': 'Trang chính',
      '/invoices': 'Hóa đơn',
    })
    expect(productConfig.permissionCodes).toEqual([
      'starter:read',
      'invoices:read',
    ])
    expect(productConfig.permissionLabels).toMatchObject({
      'starter:read': 'Xem trang chính',
      'invoices:read': 'Xem hóa đơn',
    })
  } finally {
    await removeFixture(root)
  }
})

test('feature:new adds a second feature while preserving the first', async () => {
  const root = await createTemplateFixture()
  try {
    await runFeatureNew({
      root,
      argv: ['invoices'],
      now: new Date('2026-12-30T11:00:00Z'),
    })
    const before = await snapshot(root)
    const result = await runFeatureNew({
      root,
      argv: ['team_billing', '--label', 'Hóa đơn'],
      now: new Date('2026-12-30T11:00:01Z'),
    })
    const after = await snapshot(root)
    assertOnlyProductChanges(before, after, result.changedFiles)
    const modSource = await readText(root, 'backend/src/product/mod.rs')
    expect(modSource).toContain('mod invoices;')
    expect(modSource).toContain('mod team_billing;')
    expect(modSource).toContain('.merge(invoices::routes())')
    expect(modSource).toContain('.merge(team_billing::routes())')
    expect(modSource).toContain('InvoicesRead')
    expect(modSource).toContain('TeamBillingRead')
    expect(
      await readText(root, 'backend/tests/product/main.rs'),
    ).toContain('mod feature_invoices;')
    expect(
      await readText(root, 'backend/tests/product/main.rs'),
    ).toContain('mod feature_team_billing;')
    expect(await readText(root, 'frontend/src/product/index.ts')).toContain(
      "'invoices:read': 'Xem invoices'",
    )
    expect(await readText(root, 'frontend/src/product/index.ts')).toContain(
      "'team_billing:read': 'Xem hóa đơn'",
    )
    await writeText(
      root,
      'frontend/src/product/InvoicesPage.tsx',
      'export default function InvoicesPage() { return null }\n',
    )
    await writeText(
      root,
      'frontend/src/product/TeamBillingPage.tsx',
      'export default function TeamBillingPage() { return null }\n',
    )
    const { product } = await import(
      pathToFileURL(join(root, 'frontend/src/product/index.ts')).href
    )
    expect(
      product.routes.map((route: { path: string }) => route.path),
    ).toEqual(['/notes', '/invoices', '/team-billing'])
    const { productConfig } = await import(
      pathToFileURL(join(root, 'acceptance/product/config.ts')).href
    )
    expect(productConfig.permissionCodes).toEqual(
      expect.arrayContaining([
        'notes:read',
        'invoices:read',
        'team_billing:read',
      ]),
    )
    expect(productConfig.routeLabels).toMatchObject({
      '/invoices': 'Invoices',
      '/team-billing': 'Hóa đơn',
    })
  } finally {
    await removeFixture(root)
  }
})

test('feature:new migration stays newer than existing migrations when the clock is behind', async () => {
  const root = await createTemplateFixture()
  try {
    const result = await runFeatureNew({
      root,
      argv: ['invoices'],
      now: new Date('2020-01-01T00:00:00Z'),
    })
    expect(result.changedFiles).toContainEqual({
      status: 'A',
      path: 'backend/migrations/20261229184001_add_invoices_permission.sql',
    })
  } finally {
    await removeFixture(root)
  }
})
