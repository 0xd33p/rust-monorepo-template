import { expect, test } from 'bun:test'
import { permissionLabel } from '../frontend/src/admin/permissionLabels'
import {
  safeNextPathForOrigin,
  signedInRedirectPath,
} from '../frontend/src/auth/next'
import {
  defineProductModule,
  isRegisteredProductPath,
  type ProductModule,
  type ProductModuleInput,
  type ProductRouteDefinition,
} from '../frontend/src/routing'

const origin = 'http://localhost:5173'

function route(path: string, label = 'Sample'): ProductRouteDefinition {
  return { path, label, component: () => null }
}

function productModule(
  overrides: Partial<ProductModuleInput> = {},
): ProductModule {
  return defineProductModule({
    name: 'Sample',
    pageTitle: 'Sample',
    logo: '/logo.svg',
    homePath: '/sample',
    permissionLabels: { 'sample:read': 'Read sample' },
    authCopy: {
      loginDescription: 'Sign in to continue.',
      registerDescription: 'Register to start.',
    },
    routes: [route('/sample')],
    ...overrides,
  })
}

function productWith(path = '/sample'): ProductModule {
  return productModule({ homePath: path, routes: [route(path)] })
}

test('product routes and home path register through the product module', () => {
  const product = productWith()

  expect(product.name).toBe('Sample')
  expect(product.pageTitle).toBe('Sample')
  expect(product.logo).toBe('/logo.svg')
  expect(product.homePath).toBe('/sample')
  expect(product.routes[0].label).toBe('Sample')
  expect(isRegisteredProductPath('/sample', product)).toBe(true)
  expect(isRegisteredProductPath('/sample/missing', product)).toBe(false)
  expect(isRegisteredProductPath('/admin', product)).toBe(false)
})

test('product module validation freezes routes and rejects reserved or malformed paths', () => {
  for (const path of [
    '/',
    '/setup',
    '/setup/extra',
    '/login',
    '/register',
    '/forgot-password',
    '/forgot-password/extra',
    '/reset-password',
    '/reset-password/extra',
    '/verify-email',
    '/verify-email/extra',
    '/change-password',
    '/change-password/extra',
    '/admin',
    '/admin/roles',
    '/./admin',
    '/foo/../admin',
    '/..',
    'sample',
    '/sample/',
    '/sample?x=1',
    '/sample#section',
    '//sample',
    '/sample//more',
  ]) {
    expect(() => productWith(path)).toThrow()
  }

  expect(() =>
    productModule({
      routes: [route('/sample'), route('/sample')],
    }),
  ).toThrow()
  expect(() =>
    productModule({
      homePath: '/missing',
    }),
  ).toThrow()
  expect(() =>
    productModule({
      routes: [{ path: '/sample', label: '', component: () => null }],
    }),
  ).toThrow()
  expect(() =>
    productModule({
      routes: [{ path: '/sample', label: '   ', component: () => null }],
    }),
  ).toThrow()
  expect(() =>
    productModule({
      routes: [{ path: '/sample', component: () => null }],
    }),
  ).toThrow()
  for (const overrides of [
    { name: '   ' },
    { pageTitle: '' },
    { logo: ' ' },
    { permissionLabels: { 'sample:read': '' } },
    { permissionLabels: { '': 'Read sample' } },
    { authCopy: { loginDescription: '', registerDescription: 'Register.' } },
  ]) {
    expect(() => productModule(overrides)).toThrow()
  }

  const routes = [route('/sample')]
  const product = productModule({ routes })
  routes.push(route('/extra'))
  expect(product.routes).toHaveLength(1)
  expect(product.routes[0].label).toBe('Sample')
  expect(isRegisteredProductPath('/extra', product)).toBe(false)
  expect(Object.isFrozen(product)).toBe(true)
  expect(Object.isFrozen(product.routes)).toBe(true)
  expect(Object.isFrozen(product.routes[0])).toBe(true)
  expect(Object.isFrozen(product.permissionLabels)).toBe(true)
  expect(Object.isFrozen(product.authCopy)).toBe(true)
})

test('permission labels use template then product values with description fallback', () => {
  const productLabels = {
    'sample:read': 'Xem mẫu',
    'sample:custom': 'Quyền tùy chỉnh',
    'monitoring:read': 'Không được ghi đè',
  }

  expect(permissionLabel('monitoring:read', 'description', productLabels)).toBe(
    'Xem giám sát',
  )
  expect(permissionLabel('roles:manage', 'description', productLabels)).toBe(
    'Quản lý vai trò và quyền',
  )
  expect(permissionLabel('sample:read', 'description', productLabels)).toBe(
    'Xem mẫu',
  )
  expect(permissionLabel('sample:custom', 'description', productLabels)).toBe(
    'Quyền tùy chỉnh',
  )
  expect(permissionLabel('unknown:code', 'Mô tả quyền', productLabels)).toBe(
    'Mô tả quyền',
  )
})

test('next accepts only registered internal product paths', () => {
  const product = productWith()

  expect(
    safeNextPathForOrigin(
      '?next=%2Fsample%3Ffrom%3Dguard%23section',
      product,
      origin,
    ),
  ).toBe('/sample?from=guard#section')
  expect(safeNextPathForOrigin('?next=%2Fsample', product, origin)).toBe(
    '/sample',
  )

  for (const next of [
    'https://evil.example/steal',
    '//evil.example/steal',
    '/\\evil.example/steal',
    '/admin',
    '/admin/roles',
    '/login',
    '/register',
    '/setup',
    '/reset-password',
    '/verify-email',
    '/unknown',
    '/sample/missing',
    '/unknown/../sample',
    '/%2e%2e/sample',
    '/sample/../admin',
    '/sample\n',
    'sample',
    '',
  ]) {
    const search = new URLSearchParams({ next }).toString()
    expect(
      safeNextPathForOrigin(`?${search}`, product, origin),
    ).toBeNull()
  }
  expect(safeNextPathForOrigin('', product, origin)).toBeNull()
})

test('signed-in redirects use home path except auth handoff next', () => {
  const product = productModule({
    homePath: '/dashboard',
    routes: [route('/dashboard'), route('/sample')],
  })

  expect(
    signedInRedirectPath('/', '?next=%2Fsample', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath('/setup', '?next=%2Fsample', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath('/login', '?next=%2Fsample', product, origin),
  ).toBe('/sample')
  expect(
    signedInRedirectPath(
      '/register',
      '?next=%2Fsample%3Ffrom%3Dguard',
      product,
      origin,
    ),
  ).toBe('/sample?from=guard')
  expect(
    signedInRedirectPath('/login', '?next=%2Fmissing', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath(
      '/login',
      '?next=https%3A%2F%2Fevil.example',
      product,
      origin,
    ),
  ).toBe('/dashboard')
})
