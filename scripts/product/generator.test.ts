import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'bun:test'
import { repoRoot } from '../repo'
import { applyProductChanges } from './apply'
import { readRemovalMigrationSql } from './notes-removal'
import { defineProductSpec, productIdentifiers, type ProductSpec } from './spec'

const versions = {
  templateVersion: '20261227000003',
  removalVersion: '20261230000000',
  featureVersion: '20261230000001',
}
const removalSql = readRemovalMigrationSql(repoRoot)

const specs = [
  defineProductSpec({
    slug: 'projects',
    name: 'Sample Product',
    pageTitle: 'Sample Product',
    routePath: '/projects',
    routeLabel: 'Dự án',
    permissionCode: 'projects:read',
    permissionLabel: 'Xem dự án',
    permissionDescription: 'Read projects',
    authCopy: {
      loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
      registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
    },
    logo: '/logo-square-light.svg',
    homeLinkLabel: 'Về Sample Product',
  }),
  defineProductSpec({
    slug: 'team_billing',
    name: 'Công ty Hòa Bình',
    pageTitle: 'Hóa đơn đội ngũ',
    routePath: '/team-billing',
    routeLabel: 'Hóa đơn nhóm',
    permissionCode: 'billing:read',
    permissionLabel: 'Xem hóa đơn',
    permissionDescription: 'Read team billing',
    authCopy: {
      loginDescription: 'Đăng nhập để xem hóa đơn của công ty.',
      registerDescription: 'Đăng ký tài khoản để quản lý hóa đơn.',
    },
    logo: '/brand/logo.svg',
    homeLinkLabel: 'Về Công ty Hòa Bình',
  }),
]

async function write(root: string, path: string, content: string) {
  const target = join(root, path)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, content)
}

async function fixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'product-generator-'))
  await write(
    root,
    'backend/migrations/20261227000003_create_notes.sql',
    'create table notes (id uuid primary key default gen_random_uuid());\n',
  )
  return root
}

async function assertGeneratedSlice(
  root: string,
  spec: ProductSpec,
): Promise<void> {
  const ids = productIdentifiers(spec)
  const productDir = join(root, 'backend', 'src', 'product')
  const moduleSource = await readFile(join(productDir, 'mod.rs'), 'utf8')
  expect(moduleSource).toContain(`mod ${spec.slug};`)
  expect(moduleSource).toContain(`pub use permission::{ProductPermission, ${ids.permissionType}};`)
  expect(moduleSource).toContain(`Router::new().merge(${spec.slug}::routes())`)

  const permissionSource = await readFile(join(productDir, 'permission.rs'), 'utf8')
  expect(permissionSource).toContain(`Self::${ids.permissionType} => "${spec.permissionCode}"`)
  expect(permissionSource).toContain(`pub struct ${ids.permissionType};`)

  const operationSource = await readFile(join(productDir, 'database_operation.rs'), 'utf8')
  expect(operationSource).toContain(`Self::${ids.operationVariant} => "${ids.operationName}"`)

  const routeSource = await readFile(join(productDir, ids.moduleFile), 'utf8')
  expect(routeSource).toContain(`Router::new().route("${spec.routePath}", get(${ids.handlerName}))`)
  expect(routeSource).toContain(`_permission: PermissionUser<${ids.permissionType}>`)
  expect(routeSource).toContain(`ProductDatabaseOperation::${ids.operationVariant}`)
  expect(routeSource).toContain(`failed to list ${ids.slugWords}`)
  expect(routeSource).toContain(`"${spec.slug}": []`)

  const featureTest = await readFile(join(root, 'backend', 'tests', 'product', 'feature.rs'), 'utf8')
  expect(featureTest).toContain(`.uri("${ids.apiPath}")`)
  expect(featureTest).toContain(`authorized.json()["${spec.slug}"]`)

  const migrationTest = await readFile(join(root, 'backend', 'tests', 'product', 'migration.rs'), 'utf8')
  expect(migrationTest).toContain(`"${spec.permissionCode}".to_owned()`)
  expect(migrationTest).toContain(`permission_code = '${spec.permissionCode}'`)
  const adminExpected = ['monitoring:read', spec.permissionCode, 'roles:manage']
    .sort()
    .map((code) => `"${code}".to_owned()`)
  const adminBlock = migrationTest.slice(
    migrationTest.indexOf('let admin_grants'),
    migrationTest.indexOf('let member_grants'),
  )
  let previous = -1
  for (const line of adminExpected) {
    const position = adminBlock.indexOf(line)
    expect(position).toBeGreaterThan(previous)
    previous = position
  }
  expect(migrationTest).toContain(`has_${spec.slug}`)
  expect(migrationTest).toContain(`run_to(${versions.templateVersion}, &pool)`)

  const permissionMigration = await readFile(
    join(root, 'backend', 'migrations', `${versions.featureVersion}_add_${spec.slug}_permission.sql`),
    'utf8',
  )
  expect(permissionMigration).toContain(`values ('${spec.permissionCode}', '${spec.permissionDescription}')`)
  expect(permissionMigration).toContain(
    `select id, '${spec.permissionCode}' from roles where key in ('admin', 'member');`,
  )
  const removalMigration = await readFile(
    join(root, 'backend', 'migrations', `${versions.removalVersion}_remove_notes.sql`),
    'utf8',
  )
  expect(removalMigration).toBe(`${removalSql}\n`)
  expect(
    await readFile(join(root, 'backend', 'migrations', '20261227000003_create_notes.sql'), 'utf8'),
  ).toContain('create table notes')

  const pageSource = await readFile(join(root, 'frontend', 'src', 'product', ids.pageFile), 'utf8')
  expect(pageSource).toContain(`export default function ${ids.pageComponent}(`)
  expect(pageSource).toContain("from '@/components/ui/button'")
  expect(pageSource).toContain('Đăng xuất')

  const indexSource = await readFile(join(root, 'frontend', 'src', 'product', 'index.ts'), 'utf8')
  expect(indexSource).toContain(`import ${ids.pageComponent} from './${ids.pageComponent}'`)
  expect(indexSource).toContain(`component: ${ids.pageComponent}`)

  await write(root, 'frontend/src/routing.ts', await readFile(join(repoRoot, 'frontend', 'src', 'routing.ts'), 'utf8'))
  await write(root, `frontend/src/product/${ids.pageFile}`, 'export default function Page() { return null }\n')
  const { product } = await import(pathToFileURL(join(root, 'frontend', 'src', 'product', 'index.ts')).href)
  expect(product.name).toBe(spec.name)
  expect(product.pageTitle).toBe(spec.pageTitle)
  expect(product.logo).toBe(spec.logo)
  expect(product.homePath).toBe(spec.routePath)
  expect(product.routes).toHaveLength(1)
  expect(product.routes[0].path).toBe(spec.routePath)
  expect(product.routes[0].label).toBe(spec.routeLabel)
  expect(product.permissionLabels).toEqual({ [spec.permissionCode]: spec.permissionLabel })
  expect(product.authCopy).toEqual(spec.authCopy)

  await write(root, 'acceptance/config.ts', await readFile(join(repoRoot, 'acceptance', 'config.ts'), 'utf8'))
  const { productConfig: acceptanceConfig } = await import(
    pathToFileURL(join(root, 'acceptance', 'product', 'config.ts')).href
  )
  expect(acceptanceConfig.name).toBe(spec.name)
  expect(acceptanceConfig.pageTitle).toBe(spec.pageTitle)
  expect(acceptanceConfig.logo).toBe(spec.logo)
  expect(acceptanceConfig.homePath).toBe(spec.routePath)
  expect(acceptanceConfig.homeLinkLabel).toBe(spec.homeLinkLabel)
  expect(acceptanceConfig.routeLabels).toEqual({ [spec.routePath]: spec.routeLabel })
  expect(acceptanceConfig.permissionCodes).toEqual([spec.permissionCode])
  expect(acceptanceConfig.permissionLabels).toEqual({ [spec.permissionCode]: spec.permissionLabel })
  expect(acceptanceConfig.authCopy).toEqual(spec.authCopy)
  const acceptanceIndex = await import(
    pathToFileURL(join(root, 'acceptance', 'product', 'index.ts')).href
  )
  expect(acceptanceIndex.productConfig).toEqual(acceptanceConfig)
  expect(typeof acceptanceIndex.runProductAcceptance).toBe('function')
}

for (const spec of specs) {
  test(`generate a complete product contract for ${spec.slug}`, async () => {
    const root = await fixture()
    try {
      await applyProductChanges({ root, spec, versions, removalSql })
      await assertGeneratedSlice(root, spec)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
}

test('product spec defaults auth copy, logo, description, and home link label', () => {
  const spec = defineProductSpec({
    slug: 'orders',
    name: 'Đơn hàng',
    pageTitle: 'Đơn hàng',
    routePath: '/orders',
    routeLabel: 'Đơn hàng',
    permissionCode: 'orders:read',
    permissionLabel: 'Xem đơn hàng',
  })
  expect(spec.authCopy).toEqual({
    loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
    registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
  })
  expect(spec.logo).toBe('/logo-square-light.svg')
  expect(spec.permissionDescription).toBe('Read orders')
  expect(spec.homeLinkLabel).toBe('Về Đơn hàng')
})

test('product spec rejects invalid slugs and empty labels', () => {
  const base = {
    slug: 'orders',
    name: 'Đơn hàng',
    pageTitle: 'Đơn hàng',
    routePath: '/orders',
    routeLabel: 'Đơn hàng',
    permissionCode: 'orders:read',
    permissionLabel: 'Xem đơn hàng',
  }
  expect(() => defineProductSpec({ ...base, slug: 'Orders' })).toThrow('lowercase letters')
  expect(() => defineProductSpec({ ...base, routeLabel: ' ' })).toThrow('route label')
  expect(() => defineProductSpec({ ...base, permissionLabel: '' })).toThrow('permission label')
  expect(() => defineProductSpec({ ...base, permissionCode: "orders:read'" })).toThrow(
    'permission code',
  )
  for (const routePath of ['/login', '/setup', '/admin', '/admin/users']) {
    expect(() => defineProductSpec({ ...base, routePath })).toThrow('reserved')
  }
})
