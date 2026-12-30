import { expect, test } from 'bun:test'
import {
  defineProductModule,
  isRegisteredProductPath,
  type ProductModule,
  type ProductModuleInput,
  type ProductRouteDefinition,
} from './routing'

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
