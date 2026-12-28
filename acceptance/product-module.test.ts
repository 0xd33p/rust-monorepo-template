import { expect, test } from 'bun:test'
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

function productWith(path = '/notes'): ProductModule {
  return defineProductModule({
    homePath: path,
    routes: [route(path)],
  })
}

test('product routes and home path register through the product module', () => {
  const product = productWith()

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
    defineProductModule({
      homePath: '/notes',
      routes: [route('/notes'), route('/notes')],
    }),
  ).toThrow()
  expect(() =>
    defineProductModule({
      homePath: '/missing',
      routes: [route('/notes')],
    }),
  ).toThrow()

  const routes = [route('/notes')]
  const product = defineProductModule({ homePath: '/notes', routes })
  routes.push(route('/extra'))
  expect(product.routes).toHaveLength(1)
  expect(isRegisteredProductPath('/extra', product)).toBe(false)
  expect(Object.isFrozen(product)).toBe(true)
  expect(Object.isFrozen(product.routes)).toBe(true)
  expect(Object.isFrozen(product.routes[0])).toBe(true)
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
  const product = defineProductModule({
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
