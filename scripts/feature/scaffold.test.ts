import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'bun:test'
import {
  productPermissionMigrationSql,
  productRoutesSource,
} from '../product/backend'
import { productFeatureTestSource } from '../product/feature-test'
import { productPageSource } from '../product/frontend'
import { isMigrationPath } from '../product/migrations'
import { productIdentifiers } from '../product/spec'
import { runFeatureNew } from './command'
import { parseFeatureCommand } from './flags'
import {
  assertOnlyProductChanges,
  createTemplateFixture,
  invoicesSpec,
  readText,
  removeFixture,
  snapshot,
  writeText,
} from './test-support'

const now = new Date('2026-12-30T11:00:00Z')

test('feature:new scaffolds a complete slice and preserves Notes on the template checkout', async () => {
  const root = await createTemplateFixture()
  try {
    const before = await snapshot(root)
    const result = await runFeatureNew({
      root,
      argv: ['invoices'],
      now,
    })
    const spec = parseFeatureCommand(['invoices'])
    expect(result.spec).toMatchObject({
      slug: 'invoices',
      routePath: '/invoices',
      routeLabel: 'Invoices',
      permissionCode: 'invoices:read',
      permissionLabel: 'Xem invoices',
    })
    const after = await snapshot(root)
    const { added } = assertOnlyProductChanges(
      before,
      after,
      result.changedFiles,
    )

    const migrationPath =
      'backend/migrations/20261230110000_add_invoices_permission.sql'
    expect(added).toContain(migrationPath)
    expect(isMigrationPath(migrationPath)).toBe(true)
    const migration = await readText(root, migrationPath)
    expect(migration).toBe(productPermissionMigrationSql(invoicesSpec))
    expect(migration).toContain("values ('invoices:read', 'Read invoices')")
    expect(migration).toContain(
      "select id, 'invoices:read' from roles where key in ('admin', 'member');",
    )

    const ids = productIdentifiers(spec)
    const modSource = await readText(root, 'backend/src/product/mod.rs')
    expect(modSource).toContain('mod invoices;')
    expect(modSource).toContain('mod notes;')
    expect(modSource).toContain('InvoicesRead')
    expect(modSource).toContain('NotesRead')
    expect(modSource).toContain('.merge(invoices::routes())')
    expect(modSource).toContain('.merge(notes::routes())')

    const permissionSource = await readText(
      root,
      'backend/src/product/permission.rs',
    )
    expect(permissionSource).toContain('InvoicesRead,')
    expect(permissionSource).toContain('Self::InvoicesRead => "invoices:read"')
    expect(permissionSource).toContain('pub struct InvoicesRead;')
    expect(permissionSource).toContain(
      'CombinedPermission::Product(ProductPermission::InvoicesRead);',
    )
    expect(permissionSource).toContain('[Self; 5]')
    expect(permissionSource).toContain('NotesCreate')
    expect(permissionSource).toContain('NotesUpdate')

    const operationSource = await readText(
      root,
      'backend/src/product/database_operation.rs',
    )
    expect(operationSource).toContain('InvoicesList,')
    expect(operationSource).toContain('Self::InvoicesList => "invoices_list"')
    expect(operationSource).toContain('[Self; 4]')
    expect(operationSource).toContain('NotesList')

    const routePath = `backend/src/product/${ids.moduleFile}`
    expect(added).toContain(routePath)
    const routeSource = await readText(root, routePath)
    expect(routeSource).toBe(productRoutesSource(spec))
    expect(routeSource).toContain(
      'Router::new().route("/invoices", get(list_invoices))',
    )
    expect(routeSource).toContain('_permission: PermissionUser<InvoicesRead>')
    expect(routeSource).toContain('ProductDatabaseOperation::InvoicesList')
    expect(routeSource).toContain('sqlx::query("select 1")')

    const mainSource = await readText(root, 'backend/tests/product/main.rs')
    expect(mainSource).toContain('mod feature_invoices;')
    expect(mainSource).toContain('mod permissions;')
    expect(mainSource).toContain('mod access;')
    const featureTestPath = 'backend/tests/product/feature_invoices.rs'
    expect(added).toContain(featureTestPath)
    const featureTest = await readText(root, featureTestPath)
    expect(featureTest).toBe(productFeatureTestSource(spec))
    expect(featureTest).toContain('.uri("/api/invoices")')
    expect(featureTest).toContain('authorized.json()["invoices"]')

    const pagePath = `frontend/src/product/${ids.pageFile}`
    expect(added).toContain(pagePath)
    const pageSource = await readText(root, pagePath)
    expect(pageSource).toBe(productPageSource(spec))
    expect(pageSource).toContain('ProductRouteProps')
    expect(pageSource).toContain('const product = useProduct()')

    const indexSource = await readText(root, 'frontend/src/product/index.ts')
    expect(indexSource).toContain(
      "import InvoicesPage from './InvoicesPage'",
    )
    expect(indexSource).toContain("'invoices:read': 'Xem invoices'")
    expect(indexSource).toContain(
      "{ path: '/invoices', label: 'Invoices', component: InvoicesPage }",
    )
    expect(indexSource).toContain("name: 'Sổ ghi chú'")
    expect(indexSource).toContain("homePath: '/notes'")
    expect(indexSource).toContain("'notes:read': 'Xem ghi chú'")
    expect(indexSource).toContain(
      "{ path: '/notes', label: 'Ghi chú', component: NotesPage }",
    )
    expect(indexSource).toContain(
      "loginDescription:\n      'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.'",
    )

    await writeText(
      root,
      'frontend/src/product/InvoicesPage.tsx',
      'export default function InvoicesPage() { return null }\n',
    )
    const { product } = await import(
      pathToFileURL(join(root, 'frontend/src/product/index.ts')).href
    )
    expect(product.name).toBe('Sổ ghi chú')
    expect(product.homePath).toBe('/notes')
    expect(
      product.routes.map((route: { path: string; label: string }) => ({
        path: route.path,
        label: route.label,
      })),
    ).toEqual([
      { path: '/notes', label: 'Ghi chú' },
      { path: '/invoices', label: 'Invoices' },
    ])
    expect(product.permissionLabels).toMatchObject({
      'notes:create': 'Tạo ghi chú',
      'notes:read': 'Xem ghi chú',
      'invoices:read': 'Xem invoices',
    })
    expect(product.authCopy).toEqual({
      loginDescription:
        'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.',
      registerDescription:
        'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.',
    })

    const configSource = await readText(root, 'acceptance/product/config.ts')
    expect(configSource).toContain("'/invoices': 'Invoices'")
    expect(configSource).toContain("'invoices:read'")
    expect(configSource).toContain("'invoices:read': 'Xem invoices'")
    expect(configSource).toContain("'/notes': 'Ghi chú'")
    expect(configSource).toContain("'notes:read': 'Xem ghi chú'")
    const { productConfig } = await import(
      pathToFileURL(join(root, 'acceptance/product/config.ts')).href
    )
    expect(productConfig.routeLabels).toMatchObject({
      '/notes': 'Ghi chú',
      '/invoices': 'Invoices',
    })
    expect(productConfig.permissionCodes).toEqual(
      expect.arrayContaining([
        'notes:create',
        'notes:delete',
        'notes:read',
        'notes:update',
        'invoices:read',
      ]),
    )
    expect(productConfig.permissionLabels).toMatchObject({
      'notes:create': 'Tạo ghi chú',
      'notes:read': 'Xem ghi chú',
      'invoices:read': 'Xem invoices',
    })
    expect(productConfig.authCopy).toEqual({
      loginDescription:
        'Đăng nhập bằng email và mật khẩu để tiếp tục ghi chú của bạn.',
      registerDescription:
        'Đăng ký bằng email và mật khẩu để bắt đầu ghi chú của bạn.',
    })
  } finally {
    await removeFixture(root)
  }
})
