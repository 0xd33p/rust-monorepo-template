import { expect, test } from 'bun:test'
import {
  deriveFeatureLabel,
  featureProductSpec,
  featureUsage,
  parseFeatureCommand,
} from './flags'

test('feature flags derive slug defaults with a Vietnamese permission prefix', () => {
  const spec = parseFeatureCommand(['team_billing'])
  expect(spec).toMatchObject({
    slug: 'team_billing',
    name: 'Team billing',
    pageTitle: 'Team billing',
    routePath: '/team-billing',
    routeLabel: 'Team billing',
    permissionCode: 'team_billing:read',
    permissionLabel: 'Xem team billing',
    permissionDescription: 'Read team billing',
    logo: '/logo-square-light.svg',
    homeLinkLabel: 'Về Team billing',
    authCopy: {
      loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
      registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
    },
  })
  expect(deriveFeatureLabel('invoices')).toBe('Invoices')
  expect(deriveFeatureLabel('team_billing')).toBe('Team billing')
})

test('feature --label overrides route and permission labels and trims input', () => {
  const separated = parseFeatureCommand([
    'invoices',
    '--label',
    '  Hóa đơn  ',
  ])
  expect(separated.routeLabel).toBe('Hóa đơn')
  expect(separated.permissionLabel).toBe('Xem hóa đơn')
  expect(separated.name).toBe('Hóa đơn')
  expect(separated.routePath).toBe('/invoices')
  expect(separated.permissionCode).toBe('invoices:read')

  const equals = parseFeatureCommand(['--label=Hóa đơn', 'invoices'])
  expect(equals.routeLabel).toBe('Hóa đơn')
  expect(equals.permissionLabel).toBe('Xem hóa đơn')
})

test('feature spec validates the slug and derives the permission code', () => {
  expect(
    featureProductSpec({ slug: 'orders', label: 'Đơn hàng' }),
  ).toMatchObject({
    slug: 'orders',
    routePath: '/orders',
    permissionCode: 'orders:read',
    permissionLabel: 'Xem đơn hàng',
  })
})

test('feature command rejects invalid slugs, options, and reserved routes with usage', () => {
  const cases: Array<[string[], string]> = [
    [[], 'Missing feature slug'],
    [['--label', 'Hóa đơn'], 'Missing feature slug'],
    [['Invoices'], 'lowercase letters'],
    [['team-billing'], 'lowercase letters'],
    [['1invoices'], 'lowercase letters'],
    [['_invoices'], 'lowercase letters'],
    [['invoice$'], 'lowercase letters'],
    [['login'], 'Product route /login is reserved'],
    [['register'], 'Product route /register is reserved'],
    [['setup'], 'Product route /setup is reserved'],
    [['admin'], 'Product route /admin is reserved'],
    [['verify_email'], 'Product route /verify-email is reserved'],
    [['type'], 'Feature slug type is a reserved Rust keyword'],
    [['use'], 'Feature slug use is a reserved Rust keyword'],
    [['invoices', '--unknown'], 'Unknown option "--unknown"'],
    [['invoices', '--label'], 'Missing value for --label'],
    [['invoices', '--label', '--other'], 'Missing value for --label'],
    [['invoices', '--label='], 'Value for --label must not be empty'],
    [['invoices', '--label', '   '], 'Value for --label must not be empty'],
    [
      ['invoices', '--label', 'A', '--label', 'B'],
      'Duplicate option --label',
    ],
    [['invoices', 'orders'], 'Unexpected argument "orders"'],
    [['--slug', 'invoices'], 'Unknown option "--slug"'],
  ]
  for (const [argv, expected] of cases) {
    let message = ''
    try {
      parseFeatureCommand(argv)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain(expected)
    expect(message).toContain(featureUsage)
  }
})
