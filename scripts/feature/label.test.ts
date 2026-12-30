import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test } from 'bun:test'
import { productRoutesSource } from '../product/backend'
import { productFeatureTestSource } from '../product/feature-test'
import { productPageSource } from '../product/frontend'
import { productIdentifiers } from '../product/spec'
import { runFeatureNew } from './command'
import { parseFeatureCommand } from './flags'
import {
  assertOnlyProductChanges,
  createTemplateFixture,
  readText,
  removeFixture,
  snapshot,
  writeText,
} from './test-support'

test('feature:new accepts --label and underscore slugs on the template checkout', async () => {
  const root = await createTemplateFixture()
  try {
    const before = await snapshot(root)
    const argv = ['team_billing', '--label', 'Hóa đơn']
    const result = await runFeatureNew({
      root,
      argv,
      now: new Date('2026-12-30T11:00:00Z'),
    })
    const spec = parseFeatureCommand(argv)
    expect(result.spec).toMatchObject({
      slug: 'team_billing',
      routePath: '/team-billing',
      routeLabel: 'Hóa đơn',
      permissionCode: 'team_billing:read',
      permissionLabel: 'Xem hóa đơn',
    })
    const after = await snapshot(root)
    const { added } = assertOnlyProductChanges(
      before,
      after,
      result.changedFiles,
    )
    const ids = productIdentifiers(spec)
    expect(added).toContain(
      'backend/migrations/20261230110000_add_team_billing_permission.sql',
    )
    expect(added).toContain('backend/src/product/team_billing.rs')
    expect(added).toContain('backend/tests/product/feature_team_billing.rs')
    expect(added).toContain('frontend/src/product/TeamBillingPage.tsx')
    expect(await readText(root, 'backend/src/product/team_billing.rs')).toBe(
      productRoutesSource(spec),
    )
    expect(
      await readText(root, 'backend/tests/product/feature_team_billing.rs'),
    ).toBe(productFeatureTestSource(spec))
    expect(await readText(root, 'frontend/src/product/TeamBillingPage.tsx')).toBe(
      productPageSource(spec),
    )
    expect(await readText(root, 'frontend/src/product/index.ts')).toContain(
      "'team_billing:read': 'Xem hóa đơn'",
    )
    expect(await readText(root, 'frontend/src/product/index.ts')).toContain(
      "{ path: '/team-billing', label: 'Hóa đơn', component: TeamBillingPage }",
    )
    expect(await readText(root, 'backend/src/product/permission.rs')).toContain(
      'Self::TeamBillingRead => "team_billing:read"',
    )
    expect(
      await readText(root, 'backend/src/product/database_operation.rs'),
    ).toContain('Self::TeamBillingList => "team_billing_list"')
    expect(await readText(root, 'acceptance/product/config.ts')).toContain(
      "'/team-billing': 'Hóa đơn'",
    )
    expect(await readText(root, 'acceptance/product/config.ts')).toContain(
      "'team_billing:read': 'Xem hóa đơn'",
    )
    expect(ids.pageComponent).toBe('TeamBillingPage')
    await writeText(
      root,
      'frontend/src/product/TeamBillingPage.tsx',
      'export default function TeamBillingPage() { return null }\n',
    )
    const { product } = await import(
      pathToFileURL(join(root, 'frontend/src/product/index.ts')).href
    )
    expect(
      product.routes.find(
        (route: { path: string }) => route.path === '/team-billing',
      ),
    ).toMatchObject({ path: '/team-billing', label: 'Hóa đơn' })
    expect(product.permissionLabels['team_billing:read']).toBe('Xem hóa đơn')
    const { productConfig } = await import(
      pathToFileURL(join(root, 'acceptance/product/config.ts')).href
    )
    expect(productConfig.routeLabels['/team-billing']).toBe('Hóa đơn')
    expect(productConfig.permissionLabels['team_billing:read']).toBe(
      'Xem hóa đơn',
    )
  } finally {
    await removeFixture(root)
  }
})
