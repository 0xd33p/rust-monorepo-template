import { expect, test } from 'bun:test'
import { assertFeatureChanges } from '../product/feature-scaffold'
import { runFeatureNew } from './command'
import { featureUsage } from './flags'
import {
  createTemplateFixture,
  readText,
  removeFixture,
  snapshot,
  writeText,
} from './test-support'

const now = new Date('2026-12-30T11:00:00Z')

async function expectRefusal(
  argv: string[],
  expected: string[],
  prepare?: (root: string) => Promise<void>,
): Promise<string> {
  const root = await createTemplateFixture()
  try {
    if (prepare) {
      await prepare(root)
    }
    const before = await snapshot(root)
    let message = ''
    try {
      await runFeatureNew({ root, argv, now })
    } catch (error) {
      message = (error as Error).message
    }
    const after = await snapshot(root)
    expect([...after.keys()]).toEqual([...before.keys()])
    expect([...after.entries()]).toEqual([...before.entries()])
    expect(message).toBeTruthy()
    for (const text of expected) {
      expect(message).toContain(text)
    }
    return message
  } finally {
    await removeFixture(root)
  }
}

test('feature:new refuses invalid arguments and reserved routes without changing files', async () => {
  for (const [argv, expected] of [
    [[], 'Missing feature slug'],
    [['--label', 'Hóa đơn'], 'Missing feature slug'],
    [['Invoices'], 'lowercase letters'],
    [['login'], 'Product route /login is reserved'],
    [['invoices', '--unknown'], 'Unknown option "--unknown"'],
    [['invoices', '--label'], 'Missing value for --label'],
    [['invoices', '--label='], 'Value for --label must not be empty'],
    [['invoices', '--label', 'A', '--label', 'B'], 'Duplicate option --label'],
    [['invoices', 'orders'], 'Unexpected argument "orders"'],
  ] as Array<[string[], string]>) {
    await expectRefusal(argv, [expected, featureUsage])
  }
})

test('feature:new refuses a duplicate slug before changing files', async () => {
  const root = await createTemplateFixture()
  try {
    await runFeatureNew({ root, argv: ['invoices'], now })
    const before = await snapshot(root)
    let message = ''
    try {
      await runFeatureNew({ root, argv: ['invoices'], now })
    } catch (error) {
      message = (error as Error).message
    }
    const after = await snapshot(root)
    expect([...after.entries()]).toEqual([...before.entries()])
    expect(message).toContain('Cannot create feature "invoices"')
    expect(message).toContain(
      'permission invoices:read is already registered in backend/src/product/permission.rs',
    )
    expect(message).toContain('backend module invoices already exists')
    expect(message).toContain('route /invoices is already registered')
    expect(message).toContain('frontend/src/product/InvoicesPage.tsx already exists')
    expect(message).toContain('feature_invoices already exists')
    expect(message).toContain('_add_invoices_permission.sql already exists')
    expect(message).toContain(
      'is already configured in acceptance/product/config.ts',
    )
    expect(message).toContain(
      'database operation invoices_list is already registered',
    )
  } finally {
    await removeFixture(root)
  }
})

test('feature:new refuses the existing Notes slug with every conflicting registration', async () => {
  const message = await expectRefusal(
    ['notes'],
    [
      'Cannot create feature "notes"',
      'permission notes:read is already registered',
      'backend module notes already exists',
      'route /notes is already registered',
    ],
  )
  expect(message).toContain('frontend/src/product/index.ts')
})

test('feature:new refuses an existing product permission even when the slug is new', async () => {
  await expectRefusal(
    ['ledger'],
    ['permission ledger:read is already registered in backend/src/product/permission.rs'],
    async (root) => {
      const path = 'backend/src/product/permission.rs'
      const source = await readText(root, path)
      await writeText(
        root,
        path,
        `${source}\n#[allow(dead_code)]\nconst LEDGER: &str = "ledger:read";\n`,
      )
    },
  )
})

test('feature:new refuses an existing frontend route even when the slug is new', async () => {
  await expectRefusal(
    ['ledger'],
    ['route /ledger is already registered in frontend/src/product/index.ts'],
    async (root) => {
      const path = 'frontend/src/product/index.ts'
      const source = await readText(root, path)
      await writeText(
        root,
        path,
        source.replace(
          "routes: [{ path: '/notes', label: 'Ghi chú', component: NotesPage }],",
          "routes: [{ path: '/notes', label: 'Ghi chú', component: NotesPage }, { path: '/ledger', label: 'Ledger', component: LedgerPage }],",
        ),
      )
    },
  )
})

test('feature:new refuses an existing backend module file even when the slug is new', async () => {
  await expectRefusal(
    ['ledger'],
    ['backend module ledger already exists in backend/src/product'],
    async (root) => {
      await writeText(root, 'backend/src/product/ledger.rs', 'pub fn routes() {}\n')
    },
  )
})

test('feature:new refuses existing acceptance config registrations', async () => {
  await expectRefusal(
    ['ledger'],
    [
      'route /ledger is already configured in acceptance/product/config.ts',
      'permission ledger:read is already configured in acceptance/product/config.ts',
    ],
    async (root) => {
      const path = 'acceptance/product/config.ts'
      const source = await readText(root, path)
      const updated = source
        .replace("'/notes': 'Ghi chú',", "'/notes': 'Ghi chú',\n    '/ledger': 'Ledger',")
        .replace("'notes:update',", "'notes:update',\n    'ledger:read',")
      await writeText(root, path, updated)
    },
  )
})

test('feature:new refuses an existing database operation registration', async () => {
  await expectRefusal(
    ['ledger'],
    [
      'database operation ledger_list is already registered in backend/src/product/database_operation.rs',
    ],
    async (root) => {
      await writeText(
        root,
        'backend/src/product/database_operation.rs',
        `${await readText(root, 'backend/src/product/database_operation.rs')}\nconst LEDGER: &str = "ledger_list";\n`,
      )
    },
  )
})

test('feature scaffold refuses template-owned and published migration changes', () => {
  expect(() =>
    assertFeatureChanges([
      { status: 'M', path: 'frontend/src/App.tsx', content: '' },
    ]),
  ).toThrow('outside product-owned areas')
  expect(() =>
    assertFeatureChanges([
      {
        status: 'M',
        path: 'backend/migrations/20261227000003_create_notes.sql',
        content: '',
      },
    ]),
  ).toThrow('outside product-owned areas')
  expect(() =>
    assertFeatureChanges([
      {
        status: 'A',
        path: 'backend/migrations/20261230110000_add_invoices_permission.sql',
        content: '',
      },
      { status: 'M', path: 'backend/src/product/mod.rs', content: '' },
    ]),
  ).not.toThrow()
})
