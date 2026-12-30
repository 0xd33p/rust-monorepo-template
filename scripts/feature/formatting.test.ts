import { expect, test } from 'bun:test'
import { runFeatureNew } from './command'
import {
  createInitializedFixture,
  createTemplateFixture,
  readText,
  removeFixture,
} from './test-support'

test('short feature slugs keep arrays vertical and guard constants inline', async () => {
  const root = await createTemplateFixture()
  try {
    await runFeatureNew({
      root,
      argv: ['a'],
      now: new Date('2026-12-30T11:00:00Z'),
    })
    const permissionSource = await readText(
      root,
      'backend/src/product/permission.rs',
    )
    expect(permissionSource).toContain('pub const ALL: [Self; 5] = [\n')
    expect(permissionSource).toContain(
      '    const PERMISSION: CombinedPermission = CombinedPermission::Product(ProductPermission::ARead);',
    )
    const operationSource = await readText(
      root,
      'backend/src/product/database_operation.rs',
    )
    expect(operationSource).toContain('pub const ALL: [Self; 4] = [\n')
    const modSource = await readText(root, 'backend/src/product/mod.rs')
    expect(modSource).toContain(
      'Router::new().merge(notes::routes()).merge(a::routes())',
    )
  } finally {
    await removeFixture(root)
  }
})

test('medium feature slugs choose inline and multiline rustfmt widths correctly', async () => {
  for (const slug of ['docs', 'team']) {
    const root = await createTemplateFixture()
    try {
      await runFeatureNew({
        root,
        argv: [slug],
        now: new Date('2026-12-30T11:00:00Z'),
      })
      const modSource = await readText(root, 'backend/src/product/mod.rs')
      expect(modSource).toContain(
        `Router::new().merge(notes::routes()).merge(${slug}::routes())`,
      )
      const permissionSource = await readText(
        root,
        'backend/src/product/permission.rs',
      )
      const variant = `${slug.charAt(0).toUpperCase()}${slug.slice(1)}Read`
      expect(permissionSource).toContain(
        `    const PERMISSION: CombinedPermission = CombinedPermission::Product(ProductPermission::${variant});`,
      )
    } finally {
      await removeFixture(root)
    }
  }
})

test('long feature slugs wrap guard constants and route chains like rustfmt', async () => {
  const root = await createTemplateFixture()
  try {
    await runFeatureNew({
      root,
      argv: ['team_billing'],
      now: new Date('2026-12-30T11:00:00Z'),
    })
    const permissionSource = await readText(
      root,
      'backend/src/product/permission.rs',
    )
    expect(permissionSource).toContain(
      '    const PERMISSION: CombinedPermission =\n        CombinedPermission::Product(ProductPermission::TeamBillingRead);',
    )
    const modSource = await readText(root, 'backend/src/product/mod.rs')
    expect(modSource).toContain(
      'Router::new()\n        .merge(notes::routes())\n        .merge(team_billing::routes())',
    )
  } finally {
    await removeFixture(root)
  }
})

test('initialized products keep short combined permission arrays inline', async () => {
  const root = await createInitializedFixture()
  try {
    await runFeatureNew({
      root,
      argv: ['docs'],
      now: new Date('2026-12-30T12:00:00Z'),
    })
    await runFeatureNew({
      root,
      argv: ['team'],
      now: new Date('2026-12-30T12:00:01Z'),
    })
    const permissionSource = await readText(
      root,
      'backend/src/product/permission.rs',
    )
    expect(permissionSource).toContain(
      'pub const ALL: [Self; 3] = [Self::StarterRead, Self::DocsRead, Self::TeamRead];',
    )
    expect(permissionSource).toContain(
      '    const PERMISSION: CombinedPermission = CombinedPermission::Product(ProductPermission::DocsRead);',
    )
    const modSource = await readText(root, 'backend/src/product/mod.rs')
    expect(modSource).toContain(
      'Router::new()\n        .merge(starter::routes())\n        .merge(docs::routes())\n        .merge(team::routes())',
    )
  } finally {
    await removeFixture(root)
  }
})
