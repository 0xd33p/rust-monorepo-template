import { expect, test } from 'bun:test'
import { initUsage, parseInitCommand, parseInitFlags } from './flags'

test('init defaults produce a valid Vietnamese starter product spec', () => {
  const spec = parseInitCommand([])
  expect(spec).toMatchObject({
    slug: 'starter',
    name: 'Sản phẩm của tôi',
    pageTitle: 'Sản phẩm của tôi',
    routePath: '/starter',
    routeLabel: 'Trang chính',
    permissionCode: 'starter:read',
    permissionLabel: 'Xem trang chính',
    logo: '/logo-square-light.svg',
    permissionDescription: 'Read starter',
    homeLinkLabel: 'Về Sản phẩm của tôi',
    authCopy: {
      loginDescription: 'Đăng nhập để tiếp tục sử dụng ứng dụng.',
      registerDescription: 'Đăng ký để bắt đầu sử dụng ứng dụng.',
    },
  })
})

test('init flags accept both separated and equals values', () => {
  expect(
    parseInitFlags([
      '--name',
      'Công ty Hòa Bình',
      '--route=/invoices',
      '--label',
      'Hóa đơn',
    ]),
  ).toEqual({
    name: 'Công ty Hòa Bình',
    routePath: '/invoices',
    routeLabel: 'Hóa đơn',
  })
  const spec = parseInitCommand([
    '--name',
    'Công ty Hòa Bình',
    '--route=/invoices',
    '--label',
    'Hóa đơn',
  ])
  expect(spec.name).toBe('Công ty Hòa Bình')
  expect(spec.pageTitle).toBe('Công ty Hòa Bình')
  expect(spec.routePath).toBe('/invoices')
  expect(spec.routeLabel).toBe('Hóa đơn')
  expect(spec.permissionCode).toBe('starter:read')
  expect(spec.permissionLabel).toBe('Xem trang chính')
})

test('init rejects unknown, malformed, duplicate, and invalid flags with usage', () => {
  const cases: Array<[string[], string]> = [
    [['--slug', 'orders'], 'Unknown argument "--slug"'],
    [['positional'], 'Unknown argument "positional"'],
    [['--name'], 'Missing value for --name'],
    [['--name', '--route', '/invoices'], 'Missing value for --name'],
    [['--name='], 'Value for --name must not be empty'],
    [['--name', 'A', '--name', 'B'], 'Duplicate option --name'],
    [['--route', 'invoices'], 'must be an absolute static path'],
    [['--route', '/login'], 'is reserved'],
    [['--route', '/admin/users'], 'is reserved'],
    [['--name', '   '], 'Value for --name must not be empty'],
  ]
  for (const [argv, expected] of cases) {
    let message = ''
    try {
      parseInitCommand(argv)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain(expected)
    expect(message).toContain(initUsage)
  }
})
