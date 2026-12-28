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
  type ProductRouteDefinition,
} from '../frontend/src/routing'

const origin = 'http://localhost:5173'

function route(path: string): ProductRouteDefinition {
  return { path, component: () => null }
}

function productModule(overrides: Partial<ProductModule> = {}): ProductModule {
  return defineProductModule({
    name: 'Sample',
    pageTitle: 'Sample',
    logo: '/logo.svg',
    homePath: '/notes',
    permissionLabels: { 'notes:read': 'Read notes' },
    authCopy: {
      loginDescription: 'Sign in to continue.',
      registerDescription: 'Register to start.',
    },
    routes: [route('/notes')],
    ...overrides,
  })
}

function productWith(path = '/notes'): ProductModule {
  return productModule({ homePath: path, routes: [route(path)] })
}

test('product routes and home path register through the product module', () => {
  const product = productWith()

  expect(product.name).toBe('Sample')
  expect(product.pageTitle).toBe('Sample')
  expect(product.logo).toBe('/logo.svg')
  expect(product.homePath).toBe('/notes')
  expect(isRegisteredProductPath('/notes', product)).toBe(true)
  expect(isRegisteredProductPath('/notes/missing', product)).toBe(false)
  expect(isRegisteredProductPath('/admin', product)).toBe(false)
})

test('product module validation freezes routes and rejects reserved or malformed paths', () => {
  for (const path of [
    '/',
    '/setup',
    '/setup/extra',
    '/login',
    '/register',
    '/admin',
    '/admin/roles',
    '/./admin',
    '/foo/../admin',
    '/..',
    'notes',
    '/notes/',
    '/notes?x=1',
    '/notes#section',
    '//notes',
    '/notes//more',
  ]) {
    expect(() => productWith(path)).toThrow()
  }

  expect(() =>
    productModule({
      routes: [route('/notes'), route('/notes')],
    }),
  ).toThrow()
  expect(() =>
    productModule({
      homePath: '/missing',
    }),
  ).toThrow()
  for (const overrides of [
    { name: '   ' },
    { pageTitle: '' },
    { logo: ' ' },
    { permissionLabels: { 'notes:read': '' } },
    { permissionLabels: { '': 'Read notes' } },
    { authCopy: { loginDescription: '', registerDescription: 'Register.' } },
  ]) {
    expect(() => productModule(overrides)).toThrow()
  }

  const routes = [route('/notes')]
  const product = productModule({ routes })
  routes.push(route('/extra'))
  expect(product.routes).toHaveLength(1)
  expect(isRegisteredProductPath('/extra', product)).toBe(false)
  expect(Object.isFrozen(product)).toBe(true)
  expect(Object.isFrozen(product.routes)).toBe(true)
  expect(Object.isFrozen(product.routes[0])).toBe(true)
  expect(Object.isFrozen(product.permissionLabels)).toBe(true)
  expect(Object.isFrozen(product.authCopy)).toBe(true)
})

test('permission labels use template then product values with description fallback', () => {
  const productLabels = {
    'notes:read': 'Xem ghi chú',
    'notes:custom': 'Quyền tùy chỉnh',
    'monitoring:read': 'Không được ghi đè',
  }

  expect(permissionLabel('monitoring:read', 'description', productLabels)).toBe(
    'Xem giám sát',
  )
  expect(permissionLabel('roles:manage', 'description', productLabels)).toBe(
    'Quản lý vai trò và quyền',
  )
  expect(permissionLabel('notes:read', 'description', productLabels)).toBe(
    'Xem ghi chú',
  )
  expect(permissionLabel('notes:custom', 'description', productLabels)).toBe(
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
      '?next=%2Fnotes%3Ffrom%3Dguard%23section',
      product,
      origin,
    ),
  ).toBe('/notes?from=guard#section')
  expect(safeNextPathForOrigin('?next=%2Fnotes', product, origin)).toBe(
    '/notes',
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
    '/unknown',
    '/notes/missing',
    '/unknown/../notes',
    '/%2e%2e/notes',
    '/notes/../admin',
    '/notes\n',
    'notes',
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
    routes: [route('/dashboard'), route('/notes')],
  })

  expect(
    signedInRedirectPath('/', '?next=%2Fnotes', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath('/setup', '?next=%2Fnotes', product, origin),
  ).toBe('/dashboard')
  expect(
    signedInRedirectPath('/login', '?next=%2Fnotes', product, origin),
  ).toBe('/notes')
  expect(
    signedInRedirectPath(
      '/register',
      '?next=%2Fnotes%3Ffrom%3Dguard',
      product,
      origin,
    ),
  ).toBe('/notes?from=guard')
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
